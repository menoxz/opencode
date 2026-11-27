import { Show } from "solid-js"
import { groupSummary, type GroupRow as Row } from "../../../domain/groups"

/**
 * `GroupRow` — une ligne de la vue `Groups` : nom humain, nombre d'agents, demandes en attente.
 *
 * Aucun identifiant technique n'atteint le texte : `grp_…` n'existe que dans l'attribut `data-group`,
 * pour que le test puisse cibler la ligne sans lire un identifiant à l'écran.
 */
export function GroupRow(props: { row: Row; current: boolean; onOpen: () => void }) {
  return (
    <button
      type="button"
      class="group-row"
      data-group={props.row.id}
      aria-current={props.current ? "true" : undefined}
      onClick={() => props.onOpen()}
    >
      <span class="group-name">{props.row.name}</span>
      <span class="group-meta">{groupSummary(props.row)}</span>
      <Show when={props.row.attention > 0}>
        <span class="group-flag">?</span>
      </Show>
    </button>
  )
}
