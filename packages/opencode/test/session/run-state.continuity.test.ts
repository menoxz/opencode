import { afterEach, describe, expect } from "bun:test"
import { Deferred, Effect, Fiber, Layer, Option } from "effect"
import { BackgroundJob } from "../../src/background/job"
import { MessageV2 } from "../../src/session/message-v2"
import { SessionRunState } from "../../src/session/run-state"
import { SessionID } from "../../src/session/schema"
import { SessionStatus } from "../../src/session/status"
import { disposeAllInstances } from "../fixture/fixture"
import { testEffect } from "../lib/effect"

afterEach(async () => {
  await disposeAllInstances()
})

const it = testEffect(
  Layer.mergeAll(BackgroundJob.defaultLayer, SessionStatus.defaultLayer, SessionRunState.defaultLayer),
)

const sessionID = SessionID.make("ses_continuity")
const result = null as unknown as MessageV2.WithParts

describe("session continuity", () => {
  it.instance("un run survit a l'interruption du demandeur (client detache)", () =>
    Effect.gen(function* () {
      const runState = yield* SessionRunState.Service
      const started = yield* Deferred.make<void>()
      const finished = yield* Deferred.make<void>()

      const work = Effect.gen(function* () {
        yield* Deferred.succeed(started, undefined)
        yield* Effect.sleep("200 millis")
        yield* Deferred.succeed(finished, undefined)
        return result
      })

      // Le client qui demande le run : il peut disparaitre, le travail est detenu par l'instance.
      const waiter = yield* runState
        .ensureRunning(sessionID, Effect.succeed(result), work)
        .pipe(Effect.forkChild)

      yield* Deferred.await(started)
      yield* Fiber.interrupt(waiter)

      const completed = yield* Deferred.await(finished).pipe(Effect.timeoutOption("2 seconds"))
      expect(Option.isSome(completed)).toBe(true)
    }),
  )

  it.instance("un arret explicite interrompt le run (controle positif)", () =>
    Effect.gen(function* () {
      const runState = yield* SessionRunState.Service
      const started = yield* Deferred.make<void>()
      const finished = yield* Deferred.make<void>()

      const work = Effect.gen(function* () {
        yield* Deferred.succeed(started, undefined)
        yield* Effect.sleep("2 seconds")
        yield* Deferred.succeed(finished, undefined)
        return result
      })

      yield* runState.ensureRunning(sessionID, Effect.succeed(result), work).pipe(Effect.forkChild)
      yield* Deferred.await(started)
      yield* runState.cancel(sessionID, "test")

      const completed = yield* Deferred.await(finished).pipe(Effect.timeoutOption("300 millis"))
      expect(Option.isNone(completed)).toBe(true)
    }),
  )
})
