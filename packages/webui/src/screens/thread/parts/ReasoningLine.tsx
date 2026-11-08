import { For, Show, createSignal } from "solid-js"
import type { ThreadTurn } from "../../../domain/thread"
import { formatDuration } from "../../../domain/thread"
import { Icon } from "../../../ui/icons"
import { streamCopy } from "../model"

/**
 * `ReasoningLine` — les brouillons du modèle, présentés comme **un repère d'exécution**, au même titre
 * qu'une étape d'outil.
 *
 * **Ce qui a changé le 2026-11-08, et pourquoi.** La projection concaténait tous les raisonnements d'un
 * message en une chaîne : un message d'assistant contient pourtant **plusieurs** appels au modèle
 * (mesuré sur une session réelle : 3 079 parties `reasoning` pour 465 messages, 6,6 en moyenne), et le
 * fil n'en montrait qu'un bloc — 460 blocs rendus sur 3 079. Les cinq sixièmes des raisonnements
 * n'existaient pas à l'écran, et l'ordre réel (réfléchir → agir → réfléchir) était perdu.
 *
 * La ligne porte maintenant **tous** les blocs, mais ne les monte qu'au dépliage : le `<details>` est
 * fermé par défaut et les enfants sont créés par un `Show`, donc le repos ne coûte rien. C'est la
 * distinction qui rend la densité tenable : la mesure au repos, le contenu à la demande.
 *
 * Ce qui reste au repos : le nombre d'appels, la durée cumulée, la taille totale. Ce qu'on déplie :
 * chaque bloc, numéroté, avec sa propre durée.
 */
export function ReasoningLine(props: { turn: ThreadTurn }) {
  const copy = streamCopy()
  const [open, setOpen] = createSignal(false)

  const blocks = () => props.turn.reasonings
  const running = () => blocks().some((block) => block.streaming)

  /** Durée cumulée des blocs **mesurés** ; absente si le serveur n'a borné aucun bloc. */
  const totalMs = () => {
    const known = blocks().flatMap((block) => (block.ms === undefined ? [] : [block.ms]))
    return known.length === 0 ? undefined : known.reduce((total, value) => total + value, 0)
  }

  const totalChars = () => blocks().reduce((total, block) => total + block.text.length, 0)

  return (
    <details
      class="turn-reasoning"
      classList={{ "is-running": running() }}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary class="turn-reasoning-head">
        <Icon name="plus" size={16} />
        <span class="turn-reasoning-label">{copy.reasoningLabel}</span>
        <span class="turn-reasoning-state">
          {running() ? copy.reasoningThinking : copy.reasoningThought}
        </span>
        <Show when={blocks().length > 1}>
          <span class="turn-reasoning-calls">{copy.reasoningCalls(blocks().length)}</span>
        </Show>
        <Show when={totalMs() !== undefined}>
          <span class="turn-reasoning-time">{formatDuration(totalMs() as number)}</span>
        </Show>
        <span class="turn-reasoning-size">{copy.reasoningSize(totalChars())}</span>
      </summary>

      <Show when={open()}>
        <div class="turn-reasoning-blocks">
          <For each={blocks()}>
            {(block, index) => (
              <div class="turn-reasoning-block">
                <p class="turn-reasoning-block-head">
                  <span class="turn-reasoning-index">{index() + 1}</span>
                  <Show when={block.ms !== undefined}>
                    <span class="turn-reasoning-time">{formatDuration(block.ms as number)}</span>
                  </Show>
                  <span class="turn-reasoning-size">{copy.reasoningSize(block.text.length)}</span>
                </p>
                <p class="turn-reasoning-body">{block.text}</p>
              </div>
            )}
          </For>
        </div>
      </Show>
    </details>
  )
}
