import { InstanceState } from "@/effect/instance-state"
import { Runner } from "@/effect/runner"
import { BackgroundJob } from "@/background/job"
import { Deferred, Effect, Latch, Layer, Scope, Context } from "effect"
import * as Session from "./session"
import { MessageV2 } from "./message-v2"
import { SessionID } from "./schema"
import { SessionStatus } from "./status"
import { peekCancelCause, setCancelCause, suppressWake } from "./cancel-cause"

export interface Interface {
  readonly assertNotBusy: (sessionID: SessionID) => Effect.Effect<void, Session.BusyError>
  /**
   * `cause` nomme l'arrêt dans le transcript ; `cascade: false` libère le run sans arrêter les
   * sous-agents d'arrière-plan (utilisé par le chien de garde, dont le rôle est de débloquer une
   * session, pas de détruire l'arbre d'agents).
   */
  readonly cancel: (sessionID: SessionID, cause?: string, options?: { cascade?: boolean }) => Effect.Effect<void>
  readonly ensureRunning: (
    sessionID: SessionID,
    onInterrupt: Effect.Effect<MessageV2.WithParts>,
    work: Effect.Effect<MessageV2.WithParts>,
  ) => Effect.Effect<MessageV2.WithParts>
  /** Nombre de sous-agents d'arrière-plan encore en cours pour cette session. */
  readonly pendingSubagents: (sessionID: SessionID) => Effect.Effect<number>
  readonly waitForIdle: (sessionID: SessionID) => Effect.Effect<void>
  readonly startShell: (
    sessionID: SessionID,
    onInterrupt: Effect.Effect<MessageV2.WithParts>,
    work: Effect.Effect<MessageV2.WithParts>,
    ready?: Latch.Latch,
  ) => Effect.Effect<MessageV2.WithParts, Session.BusyError>
}

export class Service extends Context.Service<Service, Interface>()("@opencode/SessionRunState") {}

export const layer = Layer.effect(
  Service,
  Effect.gen(function* () {
    const background = yield* BackgroundJob.Service
    const status = yield* SessionStatus.Service

    const state = yield* InstanceState.make(
      Effect.fn("SessionRunState.state")(function* () {
        const scope = yield* Scope.Scope
        const runners = new Map<SessionID, Runner.Runner<MessageV2.WithParts>>()
        const idleSignals = new Map<SessionID, Deferred.Deferred<void>>()
        yield* Effect.addFinalizer(
          Effect.fnUntraced(function* () {
            yield* Effect.forEach(runners.values(), (runner) => runner.cancel, {
              concurrency: "unbounded",
              discard: true,
            })
            runners.clear()
          }),
        )
        return { runners, scope, idleSignals }
      }),
    )

    const runner = Effect.fn("SessionRunState.runner")(function* (
      sessionID: SessionID,
      onInterrupt: Effect.Effect<MessageV2.WithParts>,
    ) {
      const data = yield* InstanceState.get(state)
      const existing = data.runners.get(sessionID)
      if (existing) return existing
      const next = Runner.make<MessageV2.WithParts>(data.scope, {
        onIdle: Effect.gen(function* () {
          data.runners.delete(sessionID)
          yield* status.set(sessionID, { type: "idle" })
          const signal = data.idleSignals.get(sessionID)
          if (signal) {
            data.idleSignals.delete(sessionID)
            yield* Deferred.succeed(signal, undefined).pipe(Effect.ignore)
          }
        }),
        onBusy: status.set(sessionID, { type: "busy" }),
        onInterrupt,
      })
      data.runners.set(sessionID, next)
      yield* Effect.logDebug("session runner created").pipe(
        Effect.annotateLogs({ sessionID, runners: data.runners.size }),
      )
      return next
    })

    const assertNotBusy = Effect.fn("SessionRunState.assertNotBusy")(function* (sessionID: SessionID) {
      const data = yield* InstanceState.get(state)
      const existing = data.runners.get(sessionID)
      if (existing?.busy) {
        yield* Effect.logDebug("session busy assertion failed").pipe(Effect.annotateLogs({ sessionID }))
        yield* busyError(sessionID)
      }
    })

    const cancel = Effect.fn("SessionRunState.cancel")(function* (sessionID: SessionID, cause?: string) {
      // La cause est posée AVANT la cascade : le processeur la lira quand l'abort arrivera, et
      // chaque enfant annulé pourra nommer son arrêt au lieu d'un « Aborted » nu.
      yield* Effect.sync(() =>
        setCancelCause(sessionID, cause ?? peekCancelCause(sessionID) ?? "stopped by the operator"),
      )
      // Arrêt explicite : l'arbre s'arrête avec le parent (exigence de l'opérateur), et les
      // rapports déposés par les enfants ne doivent pas relancer un run pendant l'arrêt.
      yield* Effect.sync(() => suppressWake(sessionID))
      yield* cancelBackgroundJobs(background, sessionID)
      const data = yield* InstanceState.get(state)
      const existing = data.runners.get(sessionID)
      if (!existing || !existing.busy) {
        yield* status.set(sessionID, { type: "idle" })
        return
      }
      yield* Effect.logDebug("session cancel requested").pipe(Effect.annotateLogs({ sessionID }))
      yield* existing.cancel
    })

    const ensureRunning = Effect.fn("SessionRunState.ensureRunning")(function* (
      sessionID: SessionID,
      onInterrupt: Effect.Effect<MessageV2.WithParts>,
      work: Effect.Effect<MessageV2.WithParts>,
    ) {
      return yield* (yield* runner(sessionID, onInterrupt)).ensureRunning(work)
    })

    const waitForIdle = Effect.fn("SessionRunState.waitForIdle")(function* (sessionID: SessionID) {
      const data = yield* InstanceState.get(state)
      const existing = data.runners.get(sessionID)
      if (!existing || !existing.busy) return
      let signal = data.idleSignals.get(sessionID)
      if (!signal) {
        signal = yield* Deferred.make<void>()
        data.idleSignals.set(sessionID, signal)
      }
      yield* Deferred.await(signal)
    })

    const startShell = Effect.fn("SessionRunState.startShell")(function* (
      sessionID: SessionID,
      onInterrupt: Effect.Effect<MessageV2.WithParts>,
      work: Effect.Effect<MessageV2.WithParts>,
      ready?: Latch.Latch,
    ) {
      return yield* (yield* runner(sessionID, onInterrupt))
        .startShell(work, ready)
        .pipe(
          Effect.catchTag("RunnerBusy", () =>
            Effect.gen(function* () {
              yield* Effect.logDebug("session shell rejected: busy").pipe(Effect.annotateLogs({ sessionID }))
              return yield* busyError(sessionID)
            }),
          ),
        )
    })

    const pendingSubagents = Effect.fn("SessionRunState.pendingSubagents")(function* (sessionID: SessionID) {
      return countPendingSubagents(yield* background.list(), sessionID)
    })

    return Service.of({ assertNotBusy, cancel, ensureRunning, pendingSubagents, waitForIdle, startShell })
  }),
)

export const defaultLayer = layer.pipe(
  Layer.provide(BackgroundJob.defaultLayer),
  Layer.provide(SessionStatus.defaultLayer),
)

/** Compte les jobs d'arrière-plan encore en cours dont cette session est le parent. */
export function countPendingSubagents(jobs: readonly BackgroundJob.Info[], sessionID: string) {
  return jobs.filter((job) => job.status === "running" && job.metadata?.parentSessionId === sessionID).length
}

const cancelBackgroundJobs = Effect.fn("SessionRunState.cancelBackgroundJobs")(function* (
  background: BackgroundJob.Interface,
  sessionID: SessionID,
) {
  const jobs = yield* background.list()
  const pending = new Set<string>([sessionID])
  const cancelled = new Set<string>()
  const matches = (job: BackgroundJob.Info) => {
    // A cancelling job owns its cleanup and must not recursively wait on
    // itself. Its onCancel hook still discovers every running descendant.
    if (job.status !== "running") return false
    if (cancelled.has(job.id)) return false
    if (pending.has(job.id)) return true
    if (typeof job.metadata?.sessionId === "string" && pending.has(job.metadata.sessionId)) return true
    return typeof job.metadata?.parentSessionId === "string" && pending.has(job.metadata.parentSessionId)
  }
  let batch = jobs.filter(matches)
  while (batch.length > 0) {
    yield* Effect.forEach(
      batch,
      (job) =>
        Effect.sync(() => {
          // Cascade conservée, mais nommée : chaque descendant arrêté sait qu'il l'a été parce que
          // son parent a été stoppé, au lieu d'un « Aborted » nu dans son transcript.
          const child = job.metadata?.sessionId
          if (typeof child === "string" && child !== sessionID)
            setCancelCause(child, `cancelled because its parent session ${sessionID} was stopped`)
        }).pipe(
          Effect.andThen(background.cancel(job.id)),
          Effect.tap(() =>
            Effect.sync(() => {
              cancelled.add(job.id)
              pending.add(job.id)
              if (typeof job.metadata?.sessionId === "string") pending.add(job.metadata.sessionId)
            }),
          ),
        ),
      { concurrency: "unbounded", discard: true },
    )
    batch = jobs.filter(matches)
  }
})

function busyError(sessionID: SessionID) {
  return new Session.BusyError({ sessionID })
}

export * as SessionRunState from "./run-state"
