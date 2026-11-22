import { Show, createSignal, onCleanup, onMount } from "solid-js"
import { chatState, subscribeChat } from "../../../shell/live"
import { rowState, rowStateLabel, type SubagentRow as Row } from "../../../domain/subagents"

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
  const [state, setState] = createSignal(chatState(props.row.id))

  onMount(() => {
    const stop = subscribeChat(props.row.id, setState)
    onCleanup(stop)
  })

  /** Une permission ou une question en attente arrête le travail sur l'humain, pas sur le temps. */
  const blocked = () => state().permissions.length > 0 || state().questions.length > 0
  const status = () => rowState(state().status, blocked())
  const label = () => rowStateLabel(status())

  return (
    <button
      type="button"
      class="agent-row subagent-row"
      classList={{ "is-current": props.current, "is-busy": status() === "busy", "is-blocked": blocked() }}
      data-session={props.row.id}
      data-depth={props.row.depth}
      data-status={status()}
      style={{ "--sub-depth": `${props.row.depth}` }}
      aria-current={props.current ? "true" : undefined}
      onClick={() => props.onOpen(props.row.id)}
    >
      <span class="agent-dot" aria-hidden="true" />
      <span class="agent-name">{props.row.agent}</span>
      <span class="agent-task">{props.row.title || "untitled task"}</span>
      <Show when={label()}>
        <span class="agent-state">{label()}</span>
      </Show>
    </button>
  )
}
