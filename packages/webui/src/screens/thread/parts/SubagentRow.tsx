import { Show } from "solid-js"
import type { SubagentRow as Row } from "../../../domain/subagents"
import { useSubagentState } from "../subagent-state"

/**
 * `SubagentRow` — une ligne de la vue Liste, et **son** état.
 *
 * L'abonnement vit dans la ligne, pas dans le panneau : c'est ce qui fait qu'une mise à jour d'un
 * enfant ne touche que sa ligne. Un statut tenu au panneau aurait notifié toutes les lignes à chaque
 * trame, et la liste entière aurait été recréée pour un seul agent qui parle.
 *
 * La clé de rendu est l'identifiant de session (`<For>` garde l'objet de ligne), donc l'état d'une
 * ligne ne fuit jamais sur sa voisine : la liaison est `id → état`, pas `index → état`.
 */
export function SubagentRow(props: {
  row: Row
  /** Vrai quand c'est la session affichée dans le fil principal. */
  current: boolean
  /** Le retour au parent : `true` pour le maillon le plus profond de la pile courante. */
  onOpen: (id: string) => void
}) {
  const agent = useSubagentState(props.row.id)

  return (
    <button
      type="button"
      class="agent-row subagent-row"
      classList={{ "is-current": props.current, "is-busy": agent.status() === "busy", "is-blocked": agent.blocked() }}
      data-session={props.row.id}
      data-depth={props.row.depth}
      data-status={agent.status()}
      style={{ "--sub-depth": `${props.row.depth}` }}
      aria-current={props.current ? "true" : undefined}
      onClick={() => props.onOpen(props.row.id)}
    >
      <span class="agent-dot" aria-hidden="true" />
      <span class="agent-name">{props.row.agent}</span>
      <span class="agent-task">{props.row.title || "untitled task"}</span>
      <Show when={agent.label()}>
        <span class="agent-state">{agent.label()}</span>
      </Show>
    </button>
  )
}
