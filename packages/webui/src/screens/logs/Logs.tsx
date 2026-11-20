import { For, Show, createMemo } from "solid-js"
import { logRows, logsCopy, type LogInput } from "./model"
import { EventRow } from "./parts/EventRow"

/**
 * `Logs` — le journal des événements **reçus**, à la place du panneau principal du fil (ADR-017 §H L2).
 *
 * Entrées : `entries`, le journal borné que la coque possède (`transport/events.ts`) et passe telle
 * quelle. Sorties : **aucune** — cette vue Observe, elle ne décide rien, n'appelle aucune route et ne
 * remonte aucune intention.
 *
 * Trois choses qu'elle ne fait pas, et c'est le contrat :
 *  - elle n'existe **pas au repos** : `Thread` ne la monte que lorsque la vue vaut `logs` ;
 *  - elle ne lit ni le transport, ni une globale, ni l'état d'une session : une entrée reçue est une
 *    entrée, même si elle concerne un autre fil (c'est un journal de flux, pas une conversation) ;
 *  - elle n'affiche aucun badge, aucun compteur permanent : le nombre de lignes est l'information.
 */
export function Logs(props: { entries: readonly LogInput[] }) {
  const copy = logsCopy()
  const rows = createMemo(() => logRows(props.entries))

  return (
    <div class="logs" role="log" aria-label={copy.title} aria-live="off">
      <Show when={rows().length > 0} fallback={<p class="logs-empty">{copy.empty}</p>}>
        <ol class="logs-list">
          <For each={rows()}>{(row) => <li class="logs-item"><EventRow row={row} /></li>}</For>
        </ol>
      </Show>
    </div>
  )
}
