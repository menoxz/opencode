import { For, Show, createSignal } from "solid-js"
import type { GroupRow as Row, MessageRow as Line, Performative } from "../../../domain/groups"
import { GroupLog } from "./GroupLog"
import { GroupRow } from "./GroupRow"

/**
 * `GroupsView` — la troisième vue de la feuille Sub-agents : la liste des groupes, puis le journal
 * du groupe choisi, avec son compositeur.
 *
 * Deux états seulement : on choisit un groupe, ou on lit celui qui est choisi. Pas de navigation,
 * pas d'écran intermédiaire — le contexte de la session reste visible derrière la feuille.
 */
export function GroupsView(props: {
  rows: readonly Row[]
  log: readonly Line[]
  selected?: string
  selectedGroup?: Row
  status: "idle" | "loading" | "ready" | "error"
  error?: string
  sending: boolean
  onSelect: (id: string | undefined) => void
  onSend: (group: string, performative: Performative, text: string) => void
}) {
  const [text, setText] = createSignal("")
  const [act, setAct] = createSignal<Performative>("request")
  const ACTS: { value: Performative; label: string }[] = [
    { value: "request", label: "request" },
    { value: "query", label: "question" },
    { value: "inform", label: "update" },
    { value: "propose", label: "proposal" },
  ]

  const submit = (event: SubmitEvent) => {
    event.preventDefault()
    const group = props.selected
    if (!group || !text().trim()) return
    props.onSend(group, act(), text().trim())
    setText("")
  }

  return (
    <Show
      when={props.selected && props.selectedGroup}
      fallback={
        <Show
          when={props.rows.length > 0}
          fallback={
            <p class="group-log-empty">
              <Show when={props.status === "error"} fallback="No group in this session.">
                Could not read the mailbox: {props.error ?? "transport error"}
              </Show>
            </p>
          }
        >
          <div class="group-list" role="list">
            <For each={props.rows}>
              {(row) => (
                <div role="listitem">
                  <GroupRow row={row} current={false} onOpen={() => props.onSelect(row.id)} />
                </div>
              )}
            </For>
          </div>
        </Show>
      }
    >
      <div class="group-detail">
        <header class="group-detail-head">
          <button type="button" class="group-back" onClick={() => props.onSelect(undefined)}>
            ← Groups
          </button>
          <span class="group-name">{props.selectedGroup?.name}</span>
        </header>

        <GroupLog rows={props.log} title={props.selectedGroup?.name ?? "Group"} />

        <form class="group-composer" onSubmit={submit}>
          <div class="group-act" role="group" aria-label="Act">
            <For each={ACTS}>
              {(entry) => (
                <button
                  type="button"
                  class="group-act-option"
                  aria-pressed={act() === entry.value}
                  onClick={() => setAct(entry.value)}
                >
                  {entry.label}
                </button>
              )}
            </For>
          </div>
          <input
            class="group-input"
            aria-label="Message to the group"
            placeholder="Write to the group…"
            value={text()}
            onInput={(event) => setText(event.currentTarget.value)}
          />
          <button type="submit" class="group-send" disabled={props.sending || !text().trim()}>
            {props.sending ? "Sending…" : "Send"}
          </button>
        </form>
      </div>
    </Show>
  )
}
