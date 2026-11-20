import type { LogRow } from "../model"
import { logTime } from "../model"

/**
 * `EventRow` — une entrée du journal, **fermée par défaut** (ADR-017 §H L2).
 *
 * Ce que la rangée fermée dit : le libellé du type, l'heure, et un résumé d'une ligne. Ce qu'elle ne
 * dit pas : le payload. Un journal qui montre tout en clair est un dump, et la seule lecture qu'on en
 * fait au repos est « qu'est-ce qui vient d'arriver ».
 *
 * `data-event` et `data-seq` portent le type technique et l'identifiant stable : ils sont là pour
 * l'inspection, pas pour la lecture — c'est le libellé qui parle.
 */
export function EventRow(props: { row: LogRow }) {
  const time = () => logTime(props.row.at)

  return (
    <details class="logs-row" data-event={props.row.type} data-seq={props.row.seq}>
      <summary class="logs-row-head">
        <span class="logs-row-label">{props.row.label}</span>
        <span class="logs-row-summary">{props.row.summary}</span>
        <time class="logs-row-time" datetime={props.row.at > 0 ? new Date(props.row.at).toISOString() : undefined}>
          {time()}
        </time>
      </summary>
      <pre class="logs-payload">{props.row.payload}</pre>
    </details>
  )
}
