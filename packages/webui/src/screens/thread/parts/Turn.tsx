import { Show } from "solid-js"
import type { ThreadTurn } from "../../../domain/thread"
import { threadCopy } from "../model"

/**
 * `Turn` — un message du fil : qui parle, combien d'étapes ont eu lieu, et le texte.
 *
 * Deux décisions de densité :
 *  - **le raisonnement n'arrive pas ici** (il est filtré par `domain/thread.ts`) ; les appels d'outils
 *    sont **comptés**, pas déroulés — « 3 steps » explique la durée sans noyer la réponse ;
 *  - **l'utilisateur et l'assistant ne se distinguent pas par la couleur** : par le fond et la
 *    graisse. Un accent chromatique est réservé à l'erreur (ADR-013).
 */
export function Turn(props: { turn: ThreadTurn }) {
  const copy = threadCopy()

  return (
    <article class="turn" classList={{ "is-user": props.turn.role === "user" }}>
      <header class="turn-head">
        <span class="turn-role">{props.turn.role === "user" ? copy.you : copy.assistant}</span>
        <Show when={props.turn.tools > 0}>
          <span class="turn-steps">{copy.steps(props.turn.tools)}</span>
        </Show>
      </header>

      <Show when={props.turn.text}>
        <p class="turn-text">{props.turn.text}</p>
      </Show>
    </article>
  )
}
