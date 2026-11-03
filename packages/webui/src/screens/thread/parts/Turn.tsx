import { For, Show } from "solid-js"
import type { ThreadTurn } from "../../../domain/thread"
import { threadCopy } from "../model"
import { StepLine } from "./StepLine"

/**
 * `Turn` — un message du fil : qui parle, ce qui a été exécuté, et le texte.
 *
 * Trois décisions de densité :
 *  - **le raisonnement n'arrive pas ici** (il n'entre même pas dans l'état, `domain/stream.ts`) ;
 *  - **les étapes sont une ligne chacune**, dans l'ordre, avec leur état : c'est la trajectoire de
 *    l'agent, et c'est ce qui rend un tour long compréhensible plutôt qu'inquiétant ;
 *  - **utilisateur et assistant se distinguent par le fond et la graisse**, jamais par une couleur :
 *    l'accent est réservé à l'erreur (ADR-013).
 */
export function Turn(props: { turn: ThreadTurn }) {
  const copy = threadCopy()

  return (
    <article class="turn" classList={{ "is-user": props.turn.role === "user" }}>
      <header class="turn-head">
        <span class="turn-role">{props.turn.role === "user" ? copy.you : copy.assistant}</span>
        <Show when={props.turn.streaming}>
          <span class="turn-live" aria-hidden="true" />
        </Show>
      </header>

      <Show when={props.turn.steps.length > 0}>
        <div class="turn-steps">
          <For each={props.turn.steps}>{(step) => <StepLine step={step} />}</For>
        </div>
      </Show>

      <Show when={props.turn.text}>
        <p class="turn-text">{props.turn.text}</p>
      </Show>
    </article>
  )
}
