import { Effect } from "effect"
import type { SessionID } from "@/session/schema"
import type { SessionPrompt } from "@/session/prompt"
import * as Mailbox from "./mailbox"

/**
 * Livraison ACM/1 — la seule implémentation de la matrice « actif / au repos ».
 *
 * Deux appelants : l'outil `message` (un agent écrit à un pair) et la route HTTP (l'humain écrit au
 * groupe). Dupliquer cette matrice dans les deux ferait diverger un jour le réveil et le steer sans
 * qu'aucun test ne le voie.
 */

export interface DeliveryDeps {
  prompt: (input: SessionPrompt.PromptInput) => Effect.Effect<unknown>
  status: { get: (sessionID: SessionID) => Effect.Effect<{ type: string }> }
  sessions: { get: (sessionID: SessionID) => Effect.Effect<{ agent?: string } | undefined, any> }
}

export interface DeliveryOutcome {
  receiver: string
  state: Mailbox.State
  reason?: string
}

export const deliver = (
  deps: DeliveryDeps,
  envelope: Mailbox.Envelope,
  receivers: readonly string[],
): Effect.Effect<DeliveryOutcome[]> =>
  Effect.forEach(
    receivers,
    (receiver) =>
      Effect.gen(function* () {
        const target = receiver as SessionID
        const info = yield* deps.sessions.get(target).pipe(Effect.catch(() => Effect.succeed(undefined)))
        if (!info) return { receiver, state: "failed" as const, reason: "unknown session" }

        const busy = (yield* deps.status.get(target)).type !== "idle"
        const call = Mailbox.wakes(envelope.performative)
        const wake = call && !busy

        yield* deps.prompt({
          sessionID: target,
          ...(info.agent ? { agent: info.agent } : {}),
          parts: [
            {
              type: "text" as const,
              text: Mailbox.render(envelope),
              synthetic: true,
              metadata: {
                ...(call && busy ? { steer: true } : {}),
                ...(wake ? {} : { acm_notification: true }),
                acm: {
                  id: envelope.id,
                  performative: envelope.performative,
                  source: envelope.source,
                  ...(envelope.conversation ? { conversation: envelope.conversation } : {}),
                  ...(envelope.group ? { group: envelope.group } : {}),
                },
              },
            },
          ],
          ...(wake ? {} : { noReply: true }),
        })

        return {
          receiver,
          state: "delivered" as const,
          reason: wake ? "woke" : busy ? "steered" : "deposited",
        }
      }),
    { concurrency: 1 },
  )
