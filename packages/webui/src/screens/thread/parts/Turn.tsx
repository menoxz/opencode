import { For, Match, Show, Switch } from "solid-js"
import type { ThreadTurn, TurnEntry } from "../../../domain/thread"
import { ReasoningLine } from "./ReasoningLine"
import { StepLine } from "./StepLine"
import { TurnText } from "./TurnText"
import { TurnUser } from "./TurnUser"

/**
 * `Turn` — un message du fil, rendu comme **la séquence de ce qui s'est passé**.
 *
 * **La distinction qui manquait (2026-11-08).** Un message d'assistant n'est pas un appel au modèle :
 * c'est une suite d'appels, chacun produisant son raisonnement, ses outils, parfois du texte. Le rendu
 * précédent groupait tous les steps, puis le texte, puis un raisonnement agrégé — trois blocs qui ne
 * disaient plus dans quel ordre les choses avaient eu lieu, et faisaient disparaître la plupart des
 * raisonnements.
 *
 * Ici, une seule boucle sur `turn.entries` : l'ordre affiché est celui du serveur. Trois sortes de
 * lignes, et c'est tout :
 *  - un **raisonnement** (un par appel), replié ;
 *  - une **étape d'outil**, une ligne avec son état et sa métrique ;
 *  - du **texte** de l'assistant, à sa place dans la séquence.
 *
 * Chaque ligne tient une hauteur de rangée au repos : c'est ce qui rend une trajectoire de soixante
 * appels lisible plutôt qu'inquiétante.
 */
export function Turn(props: { turn: ThreadTurn }) {
  // Un tour utilisateur a sa propre identite : trace d'une demande deja envoyee, en lecture, sans
  // sequence. Il delegue au lieu de multiplier les `Show` negatifs ici.
  if (props.turn.role === "user") return <TurnUser text={props.turn.text} at={props.turn.at} />

  return (
    <article class="turn">
      <Show when={props.turn.streaming}>
        <header class="turn-head">
          <span class="turn-live" aria-hidden="true" />
        </header>
      </Show>

      <div class="turn-flow">
        <For each={props.turn.entries}>{(entry) => <Entry entry={entry} />}</For>
      </div>
    </article>
  )
}

/**
 * Une entrée de la séquence. Le `Switch` sur trois `Match` **rétrécit** le type : c'est la seule
 * façon d'accéder à `entry.step` sans test de type répété à chaque usage.
 */
function Entry(props: { entry: TurnEntry }) {
  return (
    <Switch>
      <Match when={props.entry.kind === "step" ? props.entry : undefined}>
        {(entry) => <StepLine step={entry().step} />}
      </Match>
      <Match when={props.entry.kind === "reasoning" ? props.entry : undefined}>
        {(entry) => <ReasoningLine block={entry().block} />}
      </Match>
      <Match when={props.entry.kind === "text" ? props.entry : undefined}>
        {(entry) => <TurnText text={entry().text} role="assistant" />}
      </Match>
    </Switch>
  )
}
