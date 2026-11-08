import { For, Show } from "solid-js"
import type { AgentNode } from "../../../domain/agents"

/**
 * `AgentTree` — la hiérarchie des agents, en **arbre imbriqué**.
 *
 * Décision du 2026-11-08, après mesure : la profondeur réelle est de 2 (36 sous-agents directs,
 * 7 petits-enfants sur l'instance). Un DAG dessiné sert à montrer des nœuds **partagés** par deux
 * branches — ce que le serveur ne produit pas (un seul `parentID` par session). Il coûterait de la
 * largeur pour représenter un croisement inexistant, dans un panneau qu'on veut étroit.
 *
 * L'arbre imbriqué (`ul` dans `li`) est la forme qui encaisse **n'importe quelle profondeur** : chaque
 * niveau ajoute un filet vertical en CSS et une indentation, rien d'autre. Un aplatissement en liste
 * avec un champ `depth` aurait demandé de recalculer les connecteurs à la main à chaque ajout.
 *
 * La récursion est celle du composant, pas celle des données : `agentTree` a déjà écarté les orphelins
 * et rompu les cycles, donc ici on ne peut pas boucler.
 */
export function AgentTree(props: {
  nodes: readonly AgentNode[]
  statuses: () => Record<string, string>
  onOpen: (id: string) => void
  depth?: number
}) {
  const depth = () => props.depth ?? 0

  return (
    <ul class="agents-list" data-depth={depth()}>
      <For each={props.nodes}>
        {(node) => (
          <li class="agent-node">
            <button
              type="button"
              class="agent-row"
              classList={{ "is-busy": props.statuses()[node.id] === "busy" }}
              onClick={() => props.onOpen(node.id)}
            >
              <span class="agent-dot" aria-hidden="true" />
              <span class="agent-name">{node.agent}</span>
              <span class="agent-task">{node.title || "untitled task"}</span>
              <Show when={node.children.length > 0}>
                {/* Le compte des enfants est ce qui distingue un parent d'une feuille sans ouvrir : sans
                    lui, un agent qui a délégué ressemble à un agent qui a fini. */}
                <span class="agent-kids">{node.children.length}</span>
              </Show>
            </button>
            <Show when={node.children.length > 0}>
              <AgentTree
                nodes={node.children}
                statuses={props.statuses}
                onOpen={props.onOpen}
                depth={depth() + 1}
              />
            </Show>
          </li>
        )}
      </For>
    </ul>
  )
}
