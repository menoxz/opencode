import { For } from "solid-js"
import { edgePairs, type SubagentRow } from "../../../domain/subagents"
import { SubagentNode } from "./SubagentNode"

/**
 * `SubagentMap` — le DAG vertical de la carte C (`D-0027`, `AC-6`).
 *
 * Une liste suffit à la **topologie réelle** : le serveur ne produit qu'un `parentID` par session
 * (arbre, pas DAG partagé, `domain/agents.ts:1-15`). La profondeur devient la couche verticale.
 *
 * Les arêtes ne sont pas seulement un attribut de nœud : chaque couple parent→enfant porte **son
 * élément** (`data-from`/`data-to`), dans une couche dédiée. Le test DOM en compte autant que de
 * couples ; la géométrie exacte se mesure au navigateur, pas en jsdom.
 */
export function SubagentMap(props: {
  rows: readonly SubagentRow[]
  current?: string
  onOpen: (id: string) => void
}) {
  const edges = () => edgePairs(props.rows)

  return (
    <ul class="subagents-map" aria-label="Sub-agent orchestration map">
      <li class="map-edges" aria-hidden="true">
        <For each={edges()}>
          {(edge) => (
            <span
              class="map-edge"
              data-from={edge.from}
              data-to={edge.to}
              data-depth={props.rows.find((row) => row.id === edge.to)?.depth ?? 0}
              style={{ "--edge-depth": `${props.rows.find((row) => row.id === edge.to)?.depth ?? 0}` }}
            />
          )}
        </For>
      </li>
      <For each={props.rows}>
        {(row) => <SubagentNode row={row} current={props.current === row.id} onOpen={props.onOpen} />}
      </For>
    </ul>
  )
}
