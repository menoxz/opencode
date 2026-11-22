import { Show, createMemo, createSignal, type JSX } from "solid-js"
import { subagentRows, SUBAGENTS_VIEWS, nextSubagentsView, type SubagentsView } from "../../../domain/subagents"
import type { createAgentsState } from "../agents-state"
import { SubagentList } from "./SubagentList"

/**
 * `SubagentsPanel` — la feuille latérale des sous-agents, ouverte par l'action existante.
 *
 * Elle remplace `AgentsPanel` (D-0027). Trois choses ont changé, et chacune répond à un défaut mesuré :
 *
 *  1. **la ligne ouvre le fil principal**, pas un chat embarqué. L'ancien panneau montait un second
 *     lecteur de messages pour le même sous-agent : deux rendus, deux vocabulaires, et aucun
 *     compositeur pour le piloter. Ici `onOpen` remonte au `Thread`, qui change de session ;
 *  2. **la liste est l'état initial**, et la carte est une seconde vue du même jeu de données — la
 *     bascule ne change ni de session ni de page ;
 *  3. **au repos, rien n'est monté** : `Thread` ne rend la feuille que sous `Show`. Le panneau n'est
 *     pas un chrome permanent, c'est une action.
 *
 * La largeur reste réglable par le bord gauche : 560 px par défaut, bornée par `agents-state.ts`.
 */
export function SubagentsPanel(props: {
  state: ReturnType<typeof createAgentsState>
  /** La session affichée dans le fil, pour marquer sa ligne. */
  current?: string
  onOpen: (id: string) => void
  /** La vue Carte, en **rendu paresseux** : elle n'est construite que lorsqu'elle est choisie. */
  map?: () => JSX.Element
}) {
  const [view, setView] = createSignal<SubagentsView>("list")
  const rows = createMemo(() => subagentRows(props.state.nodes()))

  const close = () => props.state.setOpen(false)
  const pick = (next: SubagentsView) => {
    if (next === "map" && !props.map) return
    setView(nextSubagentsView(view(), next))
  }

  return (
    <Show when={props.state.open()}>
      <aside class="agents-panel" style={{ "--agents-width": `${props.state.width()}px` }} aria-label="Sub-agents">
        <div
          class="agents-grip"
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize sub-agents panel"
          onPointerDown={(event) => props.state.startResize(event)}
        />

        <header class="agents-head">
          <span class="agents-title">Sub-agents</span>
          <span class="agents-total">{props.state.count()}</span>
          <div class="agents-tabs" role="group" aria-label="Sub-agents view">
            {SUBAGENTS_VIEWS.map((entry) => (
              <button
                type="button"
                class="agents-tab"
                classList={{ "is-active": view() === entry }}
                aria-pressed={view() === entry}
                aria-label={entry === "list" ? "List" : "Map"}
                disabled={entry === "map" && !props.map}
                onClick={() => pick(entry)}
              >
                {entry === "list" ? "List" : "Map"}
              </button>
            ))}
          </div>
          <button type="button" class="agents-close" aria-label="Close sub-agents" onClick={close}>
            ✕
          </button>
        </header>

        <div class="agents-body">
          <Show
            when={props.state.count() > 0}
            fallback={<p class="agents-empty">No sub-agents in this session.</p>}
          >
            <Show when={view() === "list" || !props.map}>
              <SubagentList rows={rows()} current={props.current} onOpen={props.onOpen} />
            </Show>
            <Show when={view() === "map" && props.map}>{props.map?.()}</Show>
          </Show>
        </div>
      </aside>
    </Show>
  )
}
