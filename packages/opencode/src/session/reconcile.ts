/**
 * Réconciliation des tours laissés ouverts par un processus mort.
 *
 * Un assistant persisté sans état terminal ne peut pas être en cours d'exécution : le runner est
 * unique par session (`SessionRunState.ensureRunning`) et un nouveau runner n'existe qu'après la
 * mort du précédent. Ses parts d'outil `pending`/`running` sont donc des restes à clore, sinon le
 * TUI les affiche « en cours » indéfiniment et l'agent attend un outil qui ne rendra jamais la main.
 *
 * Mesures du 2026-11-17 sur la base réelle : 32 parts d'outil sans état terminal, dont 7 avec
 * `finish: "tool-calls"` (5 `bash`, 2 `task`) — exclus par l'ancienne condition, ils restaient
 * « en cours » à travers les redémarrages. Les 25 autres appartiennent à des messages sans `finish`
 * dans des sessions enfants mortes : seule une réconciliation déclenchée depuis le parent les
 * atteint (`tool/task.ts`, branche `action`).
 */
import { Effect } from "effect"
import { MessageV2 } from "./message-v2"
import { PromptQueue } from "./prompt-queue"
import type { Session } from "./session"
import type { SessionID } from "./schema"

export type ReconcileDeps = Pick<Session.Interface, "messages" | "updatePart" | "updateMessage">

export type ReconcileResult = {
  /** Assistants clos par cette passe. */
  assistants: number
  /** Parts d'outil passées de `pending`/`running` à `error`. */
  tools: number
}

/**
 * Clôt les tours inachevés d'une session : parts d'outil `pending`/`running` → `error` explicite
 * (`interrupted`), message porteur → `AbortedError` + `time.completed`.
 *
 * Ne doit être appelée que lorsqu'aucun runner n'est actif pour cette session : à l'amorçage d'un
 * run, ou depuis le parent quand le job de l'enfant n'est plus `running`.
 */
export const session = Effect.fn("SessionReconcile.session")(function* (
  sessions: ReconcileDeps,
  sessionID: SessionID,
) {
  const empty: ReconcileResult = { assistants: 0, tools: 0 }
  const messages = yield* sessions.messages({ sessionID }).pipe(Effect.orElseSucceed(() => [] as MessageV2.WithParts[]))
  const stale = PromptQueue.staleAssistantsAtRunStart(messages)
  if (stale.length === 0) return empty

  const end = Date.now()
  let tools = 0
  for (const message of stale) {
    for (const part of message.parts) {
      if (part.type !== "tool" || (part.state.status !== "pending" && part.state.status !== "running")) continue
      const metadata = part.state.status === "running" ? part.state.metadata : undefined
      yield* sessions.updatePart({
        ...part,
        state: {
          status: "error",
          input: part.state.input,
          error: "Tool execution interrupted before this runner started",
          metadata: { ...metadata, interrupted: true },
          time: {
            start: part.state.status === "running" ? part.state.time.start : end,
            end,
          },
        },
      })
      tools++
    }
    yield* sessions.updateMessage({
      ...message.info,
      error: new MessageV2.AbortedError({ message: "Interrupted before this runner started" }).toObject(),
      time: { ...message.info.time, completed: end },
    })
  }

  return { assistants: stale.length, tools }
})
export * as Reconcile from "./reconcile"
