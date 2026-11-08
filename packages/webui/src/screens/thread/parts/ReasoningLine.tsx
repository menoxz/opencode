import { Show, createSignal } from "solid-js"
import type { ReasoningBlock } from "../../../domain/thread"
import { formatDuration } from "../../../domain/thread"
import { Icon } from "../../../ui/icons"
import { streamCopy } from "../model"

/**
 * `ReasoningLine` — **un** appel au modèle, présenté comme un repère d'exécution.
 *
 * **Ce que cette ligne est, et n'est plus.** Elle représentait le raisonnement *d'un message*, tous
 * blocs fondus en une chaîne. Elle représente maintenant **un appel** : le message reste l'unité de
 * conversation, le raisonnement est sa granularité réelle, et l'ordre du serveur est conservé
 * (réfléchir → agir → relire → réfléchir).
 *
 * Pourquoi c'est vivable alors qu'une session mesurée porte 3 079 raisonnements : le texte n'est
 * monté qu'au dépliage (`Show` sous un `<details>` fermé). Au repos il reste sept nœuds — l'icône, le
 * libellé, l'état, la durée, la taille — et cette ligne remplace exactement ce qu'une étape d'outil
 * coûte déjà.
 *
 * L'état est porté par le **mot** (`thinking`, `thought`), jamais par une couleur : l'accent est
 * réservé à l'erreur (ADR-013).
 */
export function ReasoningLine(props: { block: ReasoningBlock }) {
  const copy = streamCopy()
  const running = () => props.block.streaming

  // Le texte n'est **créé** qu'au dépliage : un `<details>` fermé garde son contenu dans le DOM, et
  // 3 079 raisonnements de plusieurs milliers de caractères feraient payer au repos ce que personne
  // ne lit. `onToggle` est la seule source : le signal suit l'élément, il ne le précède pas.
  const [open, setOpen] = createSignal(false)

  /**
   * Les paragraphes du brouillon sont des respirations de **rédaction**, pas une structure de
   * document : le serveur y laisse des doubles sauts qui, rendus en `pre-wrap`, ouvrent chacun une
   * ligne vide de 19,5 px — **onze** dans un seul bloc mesuré le 2026-11-08. On les resserre à
   * l'affichage : le contenu reste intact, seule la respiration tombe.
   */
  const body = () => props.block.text.replace(/\n{2,}/g, "\n").trim()

  return (
    <details
      class="turn-reasoning"
      classList={{ "is-running": running() }}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary class="turn-reasoning-head">
        {/* `brain` et non `plus` : le raisonnement est le **travail du modèle**, pas un contenu
            supplémentaire. Le pictogramme du cerveau le distingue d'un appel d'outil, et `plus` ne
            disait que « il y a autre chose » (demande du 2026-11-08). */}
        <Icon name="brain" size={16} />
        <span class="turn-reasoning-label">{copy.reasoningLabel}</span>
        <span class="turn-reasoning-state">
          {running() ? copy.reasoningThinking : copy.reasoningThought}
        </span>
        <Show when={props.block.ms !== undefined}>
          <span class="turn-reasoning-time">{formatDuration(props.block.ms as number)}</span>
        </Show>
        <span class="turn-reasoning-size">{copy.reasoningSize(props.block.text.length)}</span>
      </summary>
      <Show when={open()}>
        <p class="turn-reasoning-body">{body()}</p>
      </Show>
    </details>
  )
}
