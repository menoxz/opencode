import { For, Show } from "solid-js"
import type { ThreadTurn } from "../../../domain/thread"
import { streamCopy, threadCopy } from "../model"
import { StepLine } from "./StepLine"
import { TurnText } from "./TurnText"
import { TurnUser } from "./TurnUser"

/**
 * `Turn` — un message du fil : qui parle, ce qui a été exécuté, et le texte.
 *
 * Trois décisions de densité :
 *  - **le raisonnement est là mais replié** : il occupe une ligne au repos (« Reasoning · N
 *    characters ») et se déplie en texte gris. Utile pour vérifier un agent qui invente une
 *    contrainte ; inutile pour relire une réponse ;
 *  - **les étapes sont une ligne chacune**, dans l'ordre, avec leur état : c'est la trajectoire de
 *    l'agent, et c'est ce qui rend un tour long compréhensible plutôt qu'inquiétant ;
 *  - **utilisateur et assistant se distinguent par le fond et la graisse**, jamais par une couleur :
 *    l'accent est réservé à l'erreur (ADR-013).
 */
export function Turn(props: { turn: ThreadTurn }) {
  // Un tour utilisateur a sa propre identite : trace d'une demande deja envoyee, en lecture, sans etapes
  // ni raisonnement. Il delegue au lieu de multiplier les `Show` negatifs ici.
  if (props.turn.role === "user") return <TurnUser text={props.turn.text} at={props.turn.at} />

  const copy = threadCopy()
  const live = streamCopy()

  return (
    <article class="turn">
      <header class="turn-head">
        <span class="turn-role">{copy.assistant}</span>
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
        <TurnText text={props.turn.text} role="assistant" />
      </Show>

      <Show when={props.turn.reasoning}>
        <details class="turn-reasoning">
          <summary class="turn-reasoning-head">{live.reasoning(props.turn.reasoning.length)}</summary>
          <p class="turn-reasoning-body">{props.turn.reasoning}</p>
        </details>
      </Show>
    </article>
  )
}
