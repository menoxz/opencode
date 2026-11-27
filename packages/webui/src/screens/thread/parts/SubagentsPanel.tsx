import { Show, createMemo, createSignal, type JSX } from "solid-js"
import { subagentRows, SUBAGENTS_VIEWS, nextSubagentsView, type SubagentsView } from "../../../domain/subagents"
import type { createAgentsState } from "../agents-state"
import type { createGroupsState } from "../groups-state"
import { GroupsView } from "./GroupsView"
import { SubagentList } from "./SubagentList"

const VIEW_LABEL: Record<SubagentsView, string> = { list: "List", map: "Map", groups: "Groups" }

/**
 * `SubagentsPanel` — la feuille latérale des sous-agents et de leurs groupes.
 *
 * Trois vues du même panneau : `List` (qui travaille), `Map` (où), `Groups` (qui parle à qui). Une
 * vue de plus, pas un panneau de plus : le panneau est une action, pas un chrome permanent.
 *
 * `Groups` ne dépend pas d'avoir des sous-agents : un groupe survit à ses membres, et une session
 * peut n'avoir aucun enfant tout en appartenant à un groupe.
 */
export function SubagentsPanel(props: {
  state: ReturnType<typeof createAgentsState>
  /** La session affichée dans le fil, pour marquer sa ligne. */
  current?: string
  onOpen: (id: string) => void
  /** La vue Carte, en **rendu paresseux** : elle n'est construite que lorsqu'elle est choisie. */
  map?: () => JSX.Element
  /** L'état de la messagerie ; absent tant que la fonctionnalité n'est pas branchée. */
  groups?: ReturnType<typeof createGroupsState>
}) {
  const [view, setView] = createSignal<SubagentsView>("list")
  const rows = createMemo(() => subagentRows(props.state.nodes()))

  const close = () => {
    props.groups?.close()
    props.state.setOpen(false)
  }

  const pick = (next: SubagentsView) => {
    if (next === "map" && !props.map) return
    if (next === "groups" && !props.groups) return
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
                aria-label={VIEW_LABEL[entry]}
                disabled={(entry === "map" && !props.map) || (entry === "groups" && !props.groups)}
                onClick={() => pick(entry)}
              >
                {VIEW_LABEL[entry]}
              </button>
            ))}
          </div>
          <button type="button" class="agents-close" aria-label="Close sub-agents" onClick={close}>
            ✕
          </button>
        </header>

        <div class="agents-body">
          <Show when={view() === "list"}>
            <Show when={props.state.count() > 0} fallback={<p class="agents-empty">No sub-agents in this session.</p>}>
              <SubagentList rows={rows()} current={props.current} onOpen={props.onOpen} />
            </Show>
          </Show>
          <Show when={view() === "map" && props.map}>{props.map?.()}</Show>
          <Show when={view() === "groups" && props.groups}>
            {(groups) => (
              <GroupsView
                rows={groups().rows()}
                log={groups().log()}
                selected={groups().selected()}
                selectedGroup={groups().selectedGroup()}
                status={groups().status()}
                error={groups().error()}
                sending={groups().sending()}
                onSelect={groups().select}
                onSend={groups().send}
              />
            )}
          </Show>
        </div>
      </aside>
    </Show>
  )
}
