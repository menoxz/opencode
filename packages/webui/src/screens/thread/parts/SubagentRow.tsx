import { Show, type JSX } from "solid-js"
import { agentIcon, type SubagentRow as Row } from "../../../domain/subagents"
import { GlyphSpinner } from "../../../ui/glyph-spinner"
import { Icon } from "../../../ui/icons"
import { agentColor } from "../agents-state"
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
 *
 * L'ordre suit la règle « la gauche parle » (`D-0031`) : icône, nom, libellé, pastille d'état, statut.
 * L'état vivant occupe **le même** emplacement que l'icône — il la remplace pendant `busy`, il ne
 * s'ajoute pas à côté.
 */
export function SubagentRow(props: {
  row: Row
  /** Vrai quand c'est la session affichée dans le fil principal. */
  current: boolean
  /** Le retour au parent : `true` pour le maillon le plus profond de la pile courante. */
  onOpen: (id: string) => void
}) {
  const agent = useSubagentState(props.row.id)

  /** Seule la couleur **hex** devient une variable : un nom de thème n'est pas une valeur CSS. */
  const style = (): JSX.CSSProperties => {
    const hue = agentColor(props.row.agent)
    return hue
      ? { "--sub-depth": `${props.row.depth}`, "--agent-hue": hue }
      : { "--sub-depth": `${props.row.depth}` }
  }

  return (
    <button
      type="button"
      class="agent-row subagent-row"
      classList={{ "is-current": props.current, "is-busy": agent.status() === "busy", "is-blocked": agent.blocked() }}
      data-session={props.row.id}
      data-depth={props.row.depth}
      data-status={agent.status()}
      style={style()}
      aria-current={props.current ? "true" : undefined}
      onClick={() => props.onOpen(props.row.id)}
    >
      <span class="agent-head">
        <Show when={agent.status() === "busy"} fallback={<Icon name={agentIcon(props.row.agent)} size={14} />}>
          <GlyphSpinner label={`${props.row.agent} — in progress`} />
        </Show>
      </span>
      <span class="agent-name">{props.row.agent}</span>
      <span class="agent-task">{props.row.title || "untitled task"}</span>
      <span class="agent-dot" aria-hidden="true" />
      <Show when={agent.label()}>
        <span class="agent-state">{agent.label()}</span>
      </Show>
    </button>
  )
}
