import { For } from "solid-js"
import type { SubagentRow } from "../../../domain/subagents"
import { SubagentNode } from "./SubagentNode"

/**
 * `SubagentMap` — le DAG vertical de la carte C (`D-0027`, `AC-6`).
 *
 * Une liste de nœuds suffit à la **topologie réelle** : le serveur ne produit qu'un `parentID` par
 * session (arbre, pas DAG partagé, `domain/agents.ts:1-15`). La profondeur devient donc la couche
 * verticale, et l'arête parent→enfant est portée par le rail gauche du nœud (`data-parent` dit la
 * même chose pour le diagnostic). Aucun placement, aucun zoom, aucune force : une carte qui bouge
 * sans que la donnée change serait du bruit.
 */
export function SubagentMap(props: {
  rows: readonly SubagentRow[]
  current?: string
  onOpen: (id: string) => void
}) {
  return (
    <ul class="subagents-map" aria-label="Sub-agent orchestration map">
      <For each={props.rows}>
        {(row) => <SubagentNode row={row} current={props.current === row.id} onOpen={props.onOpen} />}
      </For>
    </ul>
  )
}
