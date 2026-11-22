import { For } from "solid-js"
import type { SubagentRow as Row } from "../../../domain/subagents"
import { SubagentRow } from "./SubagentRow"

/**
 * `SubagentList` — les descendants en lignes hiérarchisées.
 *
 * Une seule liste, **aplatie** : la profondeur est une donnée de la ligne (`--sub-depth` en CSS), pas
 * une imbrication de `<ul>`. C'est ce qui permet à une ligne de garder son état quand l'arbre est
 * recomposé (une sous-session naît pendant le tour) : `<For>` retrouve l'objet par identifiant, et la
 * ligne qui ne change pas n'est pas remontée.
 */
export function SubagentList(props: {
  rows: readonly Row[]
  current?: string
  onOpen: (id: string) => void
}) {
  return (
    <ul class="agents-list subagent-list" aria-label="Sub-agents">
      <For each={props.rows}>
        {(row) => <SubagentRow row={row} current={props.current === row.id} onOpen={props.onOpen} />}
      </For>
    </ul>
  )
}
