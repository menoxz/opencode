import * as Tool from "./tool"
import DESCRIPTION from "./task.txt"
import { BackgroundJob } from "@/background/job"
import { Session } from "@/session/session"
import { SessionID, MessageID } from "../session/schema"
import { MessageV2 } from "../session/message-v2"
import { Agent } from "../agent/agent"
import { deriveSubagentSessionPermission } from "../agent/subagent-permissions"
import type { SessionPrompt } from "../session/prompt"
import { Config } from "@/config/config"
import { Cause, Effect, Exit, Option, Schema, Scope, Semaphore } from "effect"
import { EffectBridge } from "@/effect/bridge"
import { RuntimeFlags } from "@/effect/runtime-flags"
import { subagentResultPolicy } from "./subagent-summary"
import { isLeanAgent } from "./lean-output-policy"
import { hasTaskResultNotification, taskResultNotificationKey } from "./task-notification"
import {
  buildTaskEvidencePacket,
  isEvidencePacketFresh,
  type TaskEvidencePacket,
  type TaskEvidenceState,
} from "@/session/task-evidence"
import { mergeGoalFindings } from "@/session/goal-evidence"
import { Snapshot } from "@/snapshot"
import { isWakeSuppressed, peekCancelCause } from "@/session/cancel-cause"
import * as Reconcile from "@/session/reconcile"
import {
  applyStepRefs,
  pipelineWaves,
  renderPipeline,
  validatePipelineSteps,
  waveRunsTogether,
  PipelineStepSchema,
  type PipelineStep,
  type PipelineStepResult,
} from "./task-pipeline"

export interface TaskPromptOps {
  cancel(sessionID: SessionID, cause?: string): Effect.Effect<void>
  resolvePromptParts(template: string): Effect.Effect<SessionPrompt.PromptInput["parts"]>
  prompt(input: SessionPrompt.PromptInput): Effect.Effect<MessageV2.WithParts>
}

const id = "task"
const BACKGROUND_DESCRIPTION = [
  "",
  "",
  [
    "Background mode: background=true launches the subagent asynchronously and returns its task id immediately,",
    "so you never have to sit idle waiting for it. You are notified automatically when it finishes.",
    "Foreground is the default; use it when the very next thing you do depends on the result.",
  ].join(" "),
  "",
  [
    "Follow up on a background task with task_id and action:",
    "action=check reports whether it is still running and returns what it has written so far, without disturbing it;",
    "action=wait blocks until it finishes and returns its result.",
    "action=cancel stops a directly owned background task, preserving its transcript and file changes; finished tasks are unchanged.",
    "Follow-ups need only task_id and action, not launch fields.",
    "Prefer check when you can keep working, wait when you genuinely cannot proceed without it.",
  ].join(" "),
].join("\n")

const PIPELINE_DESCRIPTION = [
  "",
  "",
  [
    "Pipeline mode (steps): run several sub-agents, in order, inside this single call.",
    "Each step is {id, subagent_type, prompt, after?, access?}; a step starts only once every id in `after` has completed.",
    "Steps exchange artifacts on disk: name the file each step must write or read. Use ${steps.<id>.output} or ${steps.<id>.session} only when the next prompt truly needs a bounded step result.",
    'Within a wave, steps run together only when every one of them declares access="read"; any write step (the default) gets its own wave and never overlaps another.',
    "A failed or partial step skips its dependents with the reason, and independent steps still run: the result is one <pipeline> report with each step's state, session id and output.",
    "Use it for a known sequence (audit -> fix -> verify); never for unrelated work, and never to delegate a decision.",
  ].join(" "),
].join("\n")

const BaseParameterFields = {
  description: Schema.optional(Schema.String).annotate({
    description: "Required for launch/resume: a short (3-5 words) description",
  }),
  prompt: Schema.optional(Schema.String).annotate({
    description: "Required for launch/resume: the task for the agent to perform",
  }),
  subagent_type: Schema.optional(Schema.String).annotate({
    description: "Required for launch/resume: the specialized agent type",
  }),
  task_id: Schema.optional(Schema.String).annotate({
    description:
      "Existing task to check, wait for, cancel, or resume. Without action, continue the same subagent session with a new prompt.",
  }),
  command: Schema.optional(Schema.String).annotate({ description: "The command that triggered this task" }),
}

export const Parameters = Schema.Struct({
  ...BaseParameterFields,
  background: Schema.optional(Schema.Boolean).annotate({
    description: "Run the agent in the background. You will be notified when it completes.",
  }),
  action: Schema.optional(Schema.Literals(["check", "wait", "cancel"])).annotate({
    description:
      "Follow up using only task_id: check reports progress, wait blocks until finished, cancel stops owned background work without reverting changes.",
  }),
  timeout_minutes: Schema.optional(Schema.Number).annotate({
    description: "Only with action=wait: give up waiting after this many minutes and report the task as still running.",
  }),
  steps: Schema.optional(Schema.Array(PipelineStepSchema)).annotate({
    description:
      "Pipeline mode: an ordered graph of sub-agents executed inside this one call. Cannot be combined with task_id, action or background.",
  }),
})

const LaunchParameters = Schema.Struct({
  ...Parameters.fields,
  description: Schema.String,
  prompt: Schema.String,
  subagent_type: Schema.String,
})

function escapeTaskMarkup(text: string) {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
}

function output(sessionID: SessionID, text: string, packet?: TaskEvidencePacket) {
  return [
    `<task id="${sessionID}" state="completed">`,
    "<task_result>",
    escapeTaskMarkup(text),
    "</task_result>",
    ...(packet?.workspace
      ? [
          `<evidence_packet id="${packet.id}" workspace_fingerprint="${packet.workspace.fingerprint}" fresh="true" />`,
          "<guidance>Reuse this child evidence while the workspace fingerprint is unchanged. Re-run only checks invalidated by later writes.</guidance>",
        ]
      : []),
    "</task>",
  ].join("\n")
}

/**
 * Optional wall-clock ceiling for a subagent.
 *
 * A ceiling was once the answer to a subagent stalling the parent for an hour,
 * but it cut real work in half to solve a waiting problem. The parent no longer
 * has to wait — it can launch in the background, keep working, check progress
 * and be notified on completion — so a long subagent is no longer a stall and
 * needs no ceiling. Set OPENCODE_TASK_BUDGET_MINUTES to reinstate one.
 */
function stepLimitOutput(sessionID: SessionID, partial: string) {
  return [
    `<task id="${sessionID}" state="budget_exceeded">`,
    "<summary>Subagent stopped at its configured step budget.</summary>",
    "<task_result>",
    partial.length > 0 ? escapeTaskMarkup(partial) : "The subagent produced no final summary before the step budget.",
    "</task_result>",
    "<guidance>",
    "This result is partial and unverified; remaining work must be continued or split.",
    `Its full transcript is preserved in session ${sessionID}.`,
    "</guidance>",
    "</task>",
  ].join("\n")
}

/** Complete persisted child text, used for progress reads and post-restart salvage. */
export function childTranscriptText(messages: MessageV2.WithParts[]) {
  return messages
    .flatMap((message) =>
      message.parts.filter(isReplyText).map((part) => part.text),
    )
    .join("\n\n")
}

/**
 * Réponse du sous-agent rendue au parent. Les parts synthétiques (bloc « Guards fired », injections)
 * sont de la trace pour le fil, pas la réponse : la dernière part texte pouvait être le bloc de gardes,
 * et l'orchestrateur recevait alors « Guards fired · 2 tir(s) » au lieu du travail du sous-agent.
 */
function isReplyText(part: MessageV2.Part): part is MessageV2.TextPart {
  return part.type === "text" && !part.synthetic && !part.ignored
}

export function subagentReply(parts: readonly MessageV2.Part[]): string {
  return parts.findLast(isReplyText)?.text ?? ""
}

const childText = Effect.fn("TaskTool.childText")(function* (sessions: Session.Interface, sessionID: SessionID) {
  const messages = yield* sessions
    .messages({ sessionID })
    .pipe(Effect.catch(() => Effect.succeed([] as MessageV2.WithParts[])))
  return childTranscriptText(messages)
})

function statusOutput(input: {
  sessionID: SessionID
  status: "running" | "cancelling" | "completed" | "partial" | "blocked" | "error" | "cancelled" | "unknown"
  partial: string
  waited?: boolean
}) {
  const running = input.status === "running" || input.status === "cancelling"
  return [
    `<task id="${input.sessionID}" state="${running ? "running" : input.status}">`,
    `<summary>${
      running
        ? input.waited
          ? "Still running when the wait expired."
          : input.status === "cancelling"
            ? "Cancellation is still stopping descendant work."
            : "Still running."
        : `Finished with status ${input.status}.`
    }</summary>`,
    "<task_result>",
    input.partial.length > 0 ? escapeTaskMarkup(input.partial) : "The subagent has not written any text yet.",
    "</task_result>",
    ...(running
      ? [
          "<guidance>",
          "This is a progress read, not a result: the work above is unfinished and unverified.",
          "The subagent is still working and will notify you when it finishes — do not relaunch it, and do not poll in a loop.",
          "</guidance>",
        ]
      : []),
    "</task>",
  ].join("\n")
}

function backgroundOutput(sessionID: SessionID) {
  return [
    `<task id="${sessionID}" state="running">`,
    "<summary>Background task started</summary>",
    "<task_result>",
    "Background task started. You will be notified automatically when it finishes; do not poll for progress.",
    "Do not duplicate its work. Continue only with non-overlapping work, or stop if there is nothing else useful to do.",
    "</task_result>",
    "</task>",
  ].join("\n")
}

function backgroundMessage(input: {
  sessionID: SessionID
  description: string
  state: "completed" | "error" | "cancelled"
  text: string
  cause?: string
}) {
  const tag = input.state === "completed" ? "task_result" : input.state === "error" ? "task_error" : "task_cancelled"
  const title =
    input.state === "completed"
      ? `Background task completed: ${input.description}`
      : input.state === "error"
        ? `Background task failed: ${input.description}`
        : `Background task cancelled: ${input.description}`
  return [
    `<task id="${input.sessionID}" state="${input.state}">`,
    `<summary>${escapeTaskMarkup(title)}</summary>`,
    `<${tag}>`,
    escapeTaskMarkup(input.text),
    `</${tag}>`,
    ...(input.state === "cancelled"
      ? [
          "<guidance>",
          "This subagent was stopped before finishing — the result above is partial and unverified.",
          ...(input.cause ? [escapeTaskMarkup(`Cause: ${input.cause}`)] : []),
          "</guidance>",
        ]
      : []),
    "</task>",
  ].join("\n")
}

function errorText(error: unknown) {
  if (error instanceof Error) return error.message
  return String(error)
}

function validateTaskSession(input: {
  taskID: SessionID
  session: Session.Info
  parentSessionID: SessionID
  subagent: Agent.Info
}) {
  if (input.session.parentID !== input.parentSessionID) {
    return Effect.fail(
      new Error(`Cannot resume task ${input.taskID}: it does not belong to parent session ${input.parentSessionID}.`),
    )
  }
  if (input.session.agent && input.session.agent !== input.subagent.name) {
    return Effect.fail(
      new Error(
        `Cannot resume task ${input.taskID}: it was created for agent ${input.session.agent}, not ${input.subagent.name}.`,
      ),
    )
  }
  return Effect.succeed(input.session)
}

const lifecycleLocks = new WeakMap<BackgroundJob.Interface, Map<SessionID, Semaphore.Semaphore>>()

function lifecycleLock(background: BackgroundJob.Interface, sessionID: SessionID) {
  const locks = lifecycleLocks.get(background) ?? new Map<SessionID, Semaphore.Semaphore>()
  lifecycleLocks.set(background, locks)
  const existing = locks.get(sessionID)
  if (existing) return existing
  const next = Semaphore.makeUnsafe(1)
  locks.set(sessionID, next)
  return next
}

export const TaskTool = Tool.define(
  id,
  Effect.gen(function* () {
    const agent = yield* Agent.Service
    const background = yield* BackgroundJob.Service
    const config = yield* Config.Service
    const sessions = yield* Session.Service
    const flags = yield* RuntimeFlags.Service
    const snapshot = yield* Effect.serviceOption(Snapshot.Service)
    const scope = yield* Scope.Scope
    const evidenceLock = yield* Semaphore.make(1)

    // Suivi d'un sous-agent lancé en arrière-plan : on ne bloque plus aveuglément sur un job qui se
    // dit `running` alors que l'enfant n'écrit plus rien. Mesure du 2026-11-17 : un `task action=wait`
    // sur un enfant mort depuis 5 h attendait son `timeout_minutes` complet (20 min) sans rendre la
    // main, et le parent restait « en cours » aux yeux du TUI.
    const TASK_WAIT_CHECK_MS = 60_000
    const TASK_STALL_MS = 8 * 60_000

    const progressSignature = Effect.fn("TaskTool.progressSignature")(function* (sessionID: SessionID) {
      const msgs = yield* sessions
        .messages({ sessionID, limit: 1 })
        .pipe(Effect.orElseSucceed(() => [] as MessageV2.WithParts[]))
      const message = msgs.at(-1)
      if (!message) return "empty"
      const last = message.parts.at(-1)
      return `${message.info.id}|${message.parts.length}|${last?.id ?? "-"}`
    })

    const waitForTask = Effect.fn("TaskTool.waitForTask")(function* (input: {
      target: SessionID
      timeoutMs?: number
    }) {
      const started = Date.now()
      let seen = yield* progressSignature(input.target)
      let lastChange = Date.now()
      while (true) {
        const left = input.timeoutMs === undefined ? undefined : input.timeoutMs - (Date.now() - started)
        if (left !== undefined && left <= 0) {
          const final = yield* background.wait({ id: input.target, timeout: 0 })
          return { info: final.info, stalled: false }
        }
        const slice = left === undefined ? TASK_WAIT_CHECK_MS : Math.min(TASK_WAIT_CHECK_MS, left)
        const waited = yield* background.wait({ id: input.target, timeout: Math.max(1, slice) })
        if (!waited.timedOut) return { info: waited.info, stalled: false }
        const now = yield* progressSignature(input.target)
        if (now !== seen) {
          seen = now
          lastChange = Date.now()
          continue
        }
        if (Date.now() - lastChange >= TASK_STALL_MS) return { info: waited.info, stalled: true }
      }
    })

    // Indirection typée vers `run`, câblée après sa définition : voir le commentaire de `runPipeline`.
    // `R = never` est une exigence de typage, pas une vérité : elle empêche le besoin de services du
    // pipeline de se propager à `run` et de rendre son type inassignable à `Tool.define`.
    let runOne: (
      params: Schema.Schema.Type<typeof Parameters>,
      ctx: Tool.Context,
    ) => Effect.Effect<Tool.ExecuteResult, any, never> = () =>
      Effect.die(new Error("task pipeline runner is not wired"))

    const run = Effect.fn("TaskTool.execute")(function* (
      input: Schema.Schema.Type<typeof Parameters>,
      ctx: Tool.Context,
    ) {
      const cfg = yield* config.get()
      const caller = yield* agent.get(ctx.agent).pipe(Effect.option)
      const parentIsLean = Option.isSome(caller) && caller.value ? isLeanAgent(caller.value) : ctx.agent === "lean"
      const resultPolicy = subagentResultPolicy(parentIsLean, flags.experimentalBoundedSubagentResults)

      // Pipeline : N `task` dans un seul appel. Le mode est refusé plutôt que silencieusement ignoré
      // quand le flag est éteint, pour qu'un appel `steps` ne se transforme jamais en no-op.
      if (input.steps && input.steps.length > 0) return yield* runPipeline(input.steps, input, ctx)

      // Follow-up on an existing task: report progress, or wait for the end.
      // The parent stays free to work while a subagent runs, so it never has to
      // choose between blocking on a child and abandoning it.
      if (input.action) {
        const params = input
        if (!params.task_id)
          return yield* Effect.fail(new Error(`action=${params.action} requires the task_id of an existing task.`))
        const target = SessionID.make(params.task_id)
        const child = yield* sessions.get(target).pipe(Effect.catch(() => Effect.succeed(undefined)))
        if (!child || child.parentID !== ctx.sessionID)
          return yield* Effect.fail(new Error(`Task ${target} does not belong to this session.`))

        // Un job absent ou terminal alors que la session enfant garde des tours ouverts = enfant mort
        // (processus precedent, run interrompu). Le reconcilier AVANT de repondre evite de rapporter
        // « running » indefiniment et rend la tache relancable.
        const live = yield* background.get(target)
        if (live?.status !== "running" && live?.status !== "cancelling") {
          const reconciled = yield* Reconcile.session(sessions, target)
          if (reconciled.tools > 0)
            yield* Effect.logWarning("reconciled a dead subagent session before reporting it", {
              sessionID: target,
              assistants: reconciled.assistants,
              tools: reconciled.tools,
            })
        }

        const waited =
          params.action === "wait"
            ? yield* waitForTask({
                target,
                timeoutMs: params.timeout_minutes ? params.timeout_minutes * 60_000 : undefined,
              })
            : undefined
        const stalled = waited?.stalled === true
        const job = waited
          ? waited.info
          : params.action === "cancel"
            ? yield* lifecycleLock(background, target).withPermits(1)(
                Effect.gen(function* () {
                  const current = yield* background.get(target)
                  if (!current || (current.status !== "running" && current.status !== "cancelling")) return current
                  if (current.type !== id)
                    return yield* Effect.fail(new Error(`Task ${target} is not a managed subagent job.`))
                  const ops = ctx.extra?.promptOps as TaskPromptOps | undefined
                  if (!ops)
                    return yield* Effect.fail(
                      new Error("TaskTool requires promptOps in ctx.extra to cancel running work"),
                    )
                  return yield* background.cancel(target)
                }),
              )
            : yield* background.get(target)
        // A finished task reports exactly what the parent would have received;
        // a running one can only offer the transcript it has written so far.
        const rawReport =
          (job?.status === "completed" || job?.status === "partial" || job?.status === "blocked") && job.output
            ? job.output
            : job?.status === "error" && job.error
              ? job.error
              : yield* childText(sessions, target)
        const report = rawReport
        const evidencePacket = job?.metadata?.evidencePacket as TaskEvidencePacket | undefined
        const currentFingerprint =
          evidencePacket?.workspace && Option.isSome(snapshot)
            ? yield* snapshot.value.track().pipe(Effect.catch(() => Effect.succeed(undefined)))
            : undefined
        const evidenceFresh = evidencePacket ? isEvidencePacketFresh(evidencePacket, currentFingerprint) : undefined

        // Only a background task can be followed up on: the parent is blocked for
        // a foreground one, so it can never reach this branch.
        const followUpMetadata: { parentSessionId: SessionID; sessionId: SessionID; background?: boolean } = {
          parentSessionId: ctx.sessionID,
          sessionId: target,
          background: true,
        }

        return {
          title: params.description ?? `${params.action} task`,
          metadata: followUpMetadata,
          output: [
            statusOutput({
              sessionID: target,
              status: job?.status ?? "unknown",
              partial: report,
              waited: params.action === "wait",
            }),
            ...(stalled
              ? [
                  `[task wait] no progress for ${Math.round(TASK_STALL_MS / 60_000)} minutes: the subagent may be stuck. Use action=check to inspect it, action=cancel to stop it, then relaunch.`,
                ]
              : []),
            ...(evidencePacket?.workspace
              ? [
                  `<evidence_packet id="${evidencePacket.id}" workspace_fingerprint="${evidencePacket.workspace.fingerprint}" fresh="${evidenceFresh}" />`,
                ]
              : []),
          ].join("\n"),
        }
      }

      const params = yield* Schema.decodeUnknownEffect(LaunchParameters)(input).pipe(
        Effect.mapError(
          () =>
            new Tool.InvalidArgumentsError({
              tool: id,
              detail: "Launch/resume requires description, prompt, and subagent_type strings",
            }),
        ),
      )

      // A subagent only ever sees this prompt, so an elided one silently starves it.
      // Historical tool inputs replay as structural markers, never as inline text, so
      // an elision here means the model copied a rendering instead of writing a brief.
      if (/(?:… \[\d+ chars\]|\[\+\d+ more items\])\s*$/.test(params.prompt)) {
        return yield* Effect.fail(
          new Error(
            "Prompt is truncated: it contains a context-elision marker instead of the full brief. Resend the complete prompt.",
          ),
        )
      }
      const runInBackground = params.background === true

      if (!ctx.extra?.bypassAgentCheck) {
        yield* ctx.ask({
          permission: id,
          patterns: [params.subagent_type],
          always: ["*"],
          metadata: {
            description: params.description,
            subagent_type: params.subagent_type,
          },
        })
      }

      const next = yield* agent.get(params.subagent_type)
      if (!next) {
        return yield* Effect.fail(new Error(`Unknown agent type: ${params.subagent_type} is not a valid agent type`))
      }

      const parent = yield* sessions.get(ctx.sessionID)
      const parentAgent = parent.agent
        ? yield* agent.get(parent.agent).pipe(Effect.catchCause(() => Effect.succeed(undefined)))
        : undefined
      const session = params.task_id
        ? yield* sessions.get(SessionID.make(params.task_id)).pipe(
            Effect.catchCause(() =>
              Effect.fail(new Error(`Cannot resume task ${params.task_id}: task_id does not exist.`)),
            ),
            Effect.andThen((item) =>
              validateTaskSession({
                taskID: SessionID.make(params.task_id!),
                session: item,
                parentSessionID: ctx.sessionID,
                subagent: next,
              }),
            ),
          )
        : undefined
      const nextSession =
        session ??
        (yield* sessions.create({
          parentID: ctx.sessionID,
          title: params.description + ` (@${next.name} subagent)`,
          agent: next.name,
          permission: [
            ...deriveSubagentSessionPermission({
              parentSessionPermission: parent.permission ?? [],
              parentAgent,
              subagent: next,
            }),
            ...(cfg.experimental?.primary_tools?.map((item) => ({
              pattern: "*",
              action: "allow" as const,
              permission: item,
            })) ?? []),
          ],
        }))

      const msg = yield* MessageV2.get({ sessionID: ctx.sessionID, messageID: ctx.messageID }).pipe(Effect.orDie)
      if (msg.info.role !== "assistant") return yield* Effect.fail(new Error("Not an assistant message"))

      const model = next.model ?? {
        modelID: msg.info.modelID,
        providerID: msg.info.providerID,
      }
      const metadata = {
        parentSessionId: ctx.sessionID,
        sessionId: nextSession.id,
        model,
        ...(runInBackground ? { background: true } : {}),
      }

      const taskCallID = ctx.callID ?? `${ctx.messageID}:${nextSession.id}`
      const evidenceRevision = 1
      const persistEvidence = Effect.fn("TaskTool.persistEvidence")(function* (state: TaskEvidenceState, text: string) {
        const child = yield* sessions.get(nextSession.id)
        const workspaceFingerprint = Option.isSome(snapshot)
          ? yield* snapshot.value.track().pipe(Effect.catch(() => Effect.succeed(undefined)))
          : undefined
        const effectiveState: TaskEvidenceState =
          state === "completed" && child.goalState && child.goalState.status !== "completed" ? "partial" : state
        const packet = buildTaskEvidencePacket({
          taskCallID,
          revision: evidenceRevision,
          parentSessionID: ctx.sessionID,
          childSessionID: nextSession.id,
          state: effectiveState,
          text,
          goalState: child.goalState,
          workspaceFingerprint,
          capturedAt: workspaceFingerprint ? Date.now() : undefined,
        })
        yield* evidenceLock.withPermits(1)(
          Effect.gen(function* () {
            const current = yield* sessions.get(ctx.sessionID)
            const goalState = current.goalState
            if (!goalState) return
            const completion = goalState.completion
            const findings =
              packet.findings.length === 0
                ? goalState.findings
                : mergeGoalFindings(goalState.findings ?? [], packet.findings)
            // A child that returns proof without findings still owes that proof to the
            // parent, so the write no longer waits for a finding to arrive. The packet
            // already truncated every string when it was built, so each value is copied
            // verbatim: a subagent report is untrusted text by construction and must
            // stay text here, never become an instruction by being re-interpreted.
            const merged: Array<{ dod: string; proof: string }> = [...(completion?.evidence ?? [])]
            const seen = new Set(merged.map((item) => `${item.dod}\u0000${item.proof}`))
            for (const item of packet.tests) {
              const key = `${item.summary}\u0000${item.command}`
              if (seen.has(key)) continue
              seen.add(key)
              merged.push({ dod: item.summary, proof: item.command })
            }
            const unchanged =
              JSON.stringify(findings ?? []) === JSON.stringify(goalState.findings ?? []) &&
              JSON.stringify(merged) === JSON.stringify(completion?.evidence)
            if (unchanged) return
            yield* sessions.setGoalState({
              sessionID: ctx.sessionID,
              goalState: {
                ...goalState,
                ...(findings ? { findings } : {}),
                ...(completion ? { completion: { ...completion, evidence: merged } } : {}),
                version: goalState.version + 1,
                updatedAt: Date.now(),
              },
            })
          }),
        )
        return packet
      })

      yield* ctx.metadata({
        title: params.description,
        metadata,
      })

      const ops = ctx.extra?.promptOps as TaskPromptOps
      if (!ops) return yield* Effect.fail(new Error("TaskTool requires promptOps in ctx.extra"))

      const runTask = Effect.fn("TaskTool.runTask")(function* () {
        const prompt = resultPolicy.contract ? params.prompt + resultPolicy.contract : params.prompt
        const parts = yield* ops.resolvePromptParts(prompt)
        const result = yield* ops.prompt({
          messageID: MessageID.ascending(),
          sessionID: nextSession.id,
          model: {
            modelID: model.modelID,
            providerID: model.providerID,
          },
          agent: next.name,
          tools: {
            ...(next.permission.some((rule) => rule.permission === "todowrite") ? {} : { todowrite: false }),
            ...(next.permission.some((rule) => rule.permission === id) ? {} : { task: false }),
            ...Object.fromEntries((cfg.experimental?.primary_tools ?? []).map((item) => [item, false])),
          },
          parts,
        })
        const text = subagentReply(result.parts)
        const stepLimited = result.info.role === "assistant" && result.info.finish === "step-limit"
        const packet = yield* persistEvidence(stepLimited ? "partial" : "completed", text)
        return { text, state: packet.state, reason: stepLimited ? ("steps" as const) : undefined, packet }
      })

      // Salvage whatever the child wrote before it was stopped. The transcript
      // is persisted as it goes, so a cancelled subagent still has usable work.
      const partialText = () => childText(sessions, nextSession.id)

      const inject = Effect.fn("TaskTool.injectBackgroundResult")(function* (
        state: "completed" | "error" | "cancelled",
        text: string,
        packet?: TaskEvidencePacket,
        cause?: string,
      ) {
        const notificationKey = taskResultNotificationKey(taskCallID, evidenceRevision)
        const parentMessages = yield* sessions.messages({ sessionID: ctx.sessionID })
        if (hasTaskResultNotification(parentMessages, notificationKey)) return
        const currentParent = yield* sessions.get(ctx.sessionID)
        yield* ops
          .prompt({
            sessionID: ctx.sessionID,
            agent: currentParent.agent ?? ctx.agent,
            // Réveil du parent : le rapport est déposé comme message réel (plus de `noReply`), donc
            // le parent reprend son travail quand un sous-agent termine **ou** est annulé — c'est ce
            // qu'il attendait explicitement. Le prompt est mis en file si le parent travaille déjà,
            // ce qui évite un run supplémentaire dans ce cas. Exception : juste après un arrêt
            // explicite, le rapport est persisté SANS réveil (sinon il arme un run que l'annulation
            // en cours interrompt aussitôt, laissant un message « Aborted » vide).
            ...(isWakeSuppressed(ctx.sessionID) ? { noReply: true } : {}),
            parts: [
              {
                type: "text",
                synthetic: true,
                metadata: { background_notification: true, task_result_key: notificationKey, evidence_packet: packet },
                text: backgroundMessage({
                  sessionID: nextSession.id,
                  description: params.description,
                  state,
                  text,
                  cause,
                }),
              },
            ],
          })
          .pipe(Effect.ignore, Effect.forkIn(scope, { startImmediately: true }))
      })

      if (runInBackground) {
        return yield* lifecycleLock(background, nextSession.id).withPermits(1)(
          Effect.gen(function* () {
            const existing = yield* background.get(nextSession.id)
            if (existing?.status === "running")
              return yield* Effect.fail(new Error(`Task ${nextSession.id} is already running.`))
            const info = yield* background.start({
              id: nextSession.id,
              type: id,
              title: params.description,
              metadata,
              // The session runner is a separate fiber from the background job.
              // Tie both lifecycles together for every cancellation path, not
              // only action=cancel follow-ups.
              onCancel: ops.cancel(nextSession.id),
              // A background subagent cannot stall the parent, but it can still burn
              // tokens forever unattended. Same ceiling as the foreground path.
              // Aucune limite de temps sur un sous-agent : il travaille jusqu'à rendre son résultat,
              // être annulé ou échouer (demande du 2026-11-17). Le seul plafond est le parent, qui
              // l'arrête — et cette cascade reste voulue.
              run: runTask().pipe(
                Effect.flatMap((value) =>
                  value.state === "completed"
                    ? inject("completed", value.text, value.packet).pipe(
                        Effect.ignore,
                        Effect.as({
                          status: "completed",
                          output: value.text,
                          metadata: { evidencePacket: value.packet },
                        } as BackgroundJob.TerminalResult),
                      )
                    : inject("cancelled", value.text, value.packet, "stopped at its configured step budget").pipe(
                        Effect.ignore,
                        Effect.as({
                          status: "partial",
                          output: value.text,
                          reason: value.reason ?? "steps",
                          metadata: { evidencePacket: value.packet },
                        } as BackgroundJob.TerminalResult),
                      ),
                ),
                Effect.onInterrupt(() =>
                  // `catchCause` ne voit pas les interruptions : c'est ici, et nulle part ailleurs,
                  // qu'un sous-agent annulé peut rendre la main. L'ancien code n'y faisait rien
                  // (`Cause.hasInterruptsOnly → Effect.void`), donc le parent n'apprenait jamais
                  // l'arrêt (mesure du 2026-11-17 : 4 annulations, zéro notification).
                  Effect.gen(function* () {
                    const partial = yield* partialText()
                    yield* inject(
                      "cancelled",
                      partial,
                      undefined,
                      peekCancelCause(nextSession.id) ?? "cancelled",
                    ).pipe(Effect.ignore)
                  }).pipe(Effect.uninterruptible),
                ),
                Effect.catchCause((cause) =>
                  inject("error", errorText(Cause.squash(cause)))
                    .pipe(Effect.ignore)
                    .pipe(Effect.andThen(Effect.failCause(cause))),
                ),
              ),
            })

            return {
              title: params.description,
              metadata: {
                ...metadata,
                jobId: info.id,
              },
              output: backgroundOutput(nextSession.id),
            }
          }),
        )
      }

      yield* lifecycleLock(background, nextSession.id).withPermits(1)(
        Effect.gen(function* () {
          const existing = yield* background.get(nextSession.id)
          if (existing?.status === "running")
            return yield* Effect.fail(new Error(`Task ${nextSession.id} is already running.`))
        }),
      )

      const runCancel = yield* EffectBridge.make()
      const cancel = ops.cancel(nextSession.id)

      function onAbort() {
        runCancel.fork(cancel)
      }

      return yield* Effect.acquireUseRelease(
        Effect.sync(() => {
          ctx.abort.addEventListener("abort", onAbort)
        }),
        () =>
          Effect.gen(function* () {
            // Aucune limite de temps sur un sous-agent, premier plan compris (demande du
            // 2026-11-17) : il travaille jusqu'à rendre son résultat, être annulé ou échouer.
            const result = yield* runTask()

            if (result.state === "partial") {
              return {
                title: params.description,
                metadata: {
                  ...metadata,
                  outcome: "partial",
                  reason: result.reason,
                  evidencePacket: result.packet,
                },
                output: stepLimitOutput(nextSession.id, result.text),
              }
            }
            return {
              title: params.description,
              metadata: { ...metadata, evidencePacket: result.packet },
              output: output(nextSession.id, result.text, result.packet),
            }
          }),
        (_, exit) =>
          Effect.gen(function* () {
            if (Exit.hasInterrupts(exit)) yield* cancel
          }).pipe(
            Effect.ensuring(
              Effect.sync(() => {
                ctx.abort.removeEventListener("abort", onAbort)
              }),
            ),
          ),
      )
    })

    /**
     * Pipeline : chaque étape repasse par `runOne`, donc elle hérite de tout le chemin existant
     * (permission, session enfant, paquet de preuve, annulation) sans le dupliquer.
     *
     * Sûreté : une vague n'est parallèle que si toutes ses étapes sont en lecture seule. Une étape
     * d'écriture occupe seule sa vague, et le défaut est « écriture » : un modèle qui ne déclare
     * rien ne peut pas provoquer deux écritures concurrentes.
     *
     * `runOne` est une indirection typée plutôt que `run` capturé : `run` appelle `runPipeline` qui
     * rappelle `run`, et cette référence dans son propre initialiseur empêche TypeScript de le typer.
     */
    const runPipeline = (
      steps: readonly PipelineStep[],
      input: Schema.Schema.Type<typeof Parameters>,
      ctx: Tool.Context,
    ): Effect.Effect<Tool.ExecuteResult, Error, never> =>
      Effect.gen(function* () {
      if (!flags.experimentalTaskPipeline)
        return yield* Effect.fail(
          new Error("task pipeline is disabled. Set OPENCODE_EXPERIMENTAL_TASK_PIPELINE=true to opt in."),
        )
      if (input.task_id || input.action)
        return yield* Effect.fail(
          new Error("A task pipeline launches its own sub-agents: task_id and action cannot be combined with steps."),
        )
      if (input.background)
        return yield* Effect.fail(new Error("A task pipeline runs in the foreground: background is not supported."))

      const errors = validatePipelineSteps(steps)
      if (errors.length > 0) return yield* Effect.fail(new Error(`Invalid task pipeline: ${errors.join("; ")}`))

      const byId = new Map(steps.map((step) => [step.id, step]))
      const results = new Map<string, PipelineStepResult>()

      const runStep = (step: PipelineStep) =>
        Effect.gen(function* () {
          // callID retiré : chaque étape doit persister son propre paquet de preuve, pas écraser
          // celui de l'appel parent.
          const exit = yield* Effect.exit(
            runOne(
              {
                description: step.id,
                prompt: applyStepRefs(step.prompt, results),
                subagent_type: step.subagent_type,
              },
              { ...ctx, callID: undefined },
            ),
          )

          if (Exit.isFailure(exit)) {
            results.set(step.id, {
              id: step.id,
              agent: step.subagent_type,
              state: "failed",
              output: "",
              reason: errorText(Cause.squash(exit.cause)),
            })
            return
          }

          const value = exit.value
          results.set(step.id, {
            id: step.id,
            agent: step.subagent_type,
            state: value.metadata?.outcome === "partial" ? "partial" : "completed",
            sessionID: value.metadata?.sessionId,
            output: value.output,
          })
        })

      for (const wave of pipelineWaves(steps)) {
        const runnable: PipelineStep[] = []
        for (const id of wave) {
          const step = byId.get(id)
          if (!step) continue
          const blocked = (step.after ?? []).find((dep) => results.get(dep)?.state !== "completed")
          if (blocked) {
            results.set(id, {
              id,
              agent: step.subagent_type,
              state: "skipped",
              output: "",
              reason: `dependency ${blocked} did not complete`,
            })
            continue
          }
          runnable.push(step)
        }
        if (runnable.length === 0) continue
        yield* Effect.forEach(runnable, runStep, {
          concurrency: waveRunsTogether(runnable) ? "unbounded" : 1,
        })
      }

      const ordered = steps
        .map((step) => results.get(step.id))
        .filter((value): value is PipelineStepResult => value !== undefined)

      return {
        title: `pipeline: ${steps.map((step) => step.id).join(" → ")}`,
        metadata: {
          pipeline: ordered.map((result) => ({
            id: result.id,
            agent: result.agent,
            state: result.state,
            sessionId: result.sessionID,
          })),
        },
        output: renderPipeline(ordered),
      }
    })

    runOne = (params, ctx) => run(params, ctx) as Effect.Effect<Tool.ExecuteResult, any, never>

    return {
      description: DESCRIPTION + BACKGROUND_DESCRIPTION + (flags.experimentalTaskPipeline ? PIPELINE_DESCRIPTION : ""),
      parameters: Parameters,
      execute: (params: Schema.Schema.Type<typeof Parameters>, ctx: Tool.Context) =>
        run(params, ctx).pipe(Effect.orDie),
    }
  }),
)
