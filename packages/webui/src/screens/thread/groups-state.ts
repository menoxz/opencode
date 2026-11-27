import { createMemo, createSignal, onCleanup } from "solid-js"
import {
  groupRows,
  messageRows,
  type Group,
  type GroupRow,
  type Message,
  type MessageRow,
  type Performative,
} from "../../domain/groups"
import { fetchMailbox, sendAgentMessage } from "../../transport/messaging"

/**
 * L'état de la vue `Groups` d'une session.
 *
 * Trois partis pris :
 *  - **rien n'est chargé tant que la feuille est fermée** : `refresh` n'est appelé que sur ouverture
 *    et sur sélection, sinon chaque session ouverte interrogerait le serveur pour rien ;
 *  - **le rafraîchissement est un intervalle court** tant qu'un groupe est sélectionné, parce qu'un
 *    journal qui ne bouge pas pendant qu'un agent travaille est un journal qui ment ;
 *  - **une erreur est un état**, jamais un tableau vide : l'écran doit pouvoir dire « je n'ai pas pu
 *    lire », pas « il n'y a rien ».
 */
export type GroupsStatus = "idle" | "loading" | "ready" | "error"

export function createGroupsState(input: { sessionID: () => string }) {
  const [groups, setGroups] = createSignal<Group[]>([])
  const [messages, setMessages] = createSignal<Message[]>([])
  const [selected, setSelected] = createSignal<string>()
  const [status, setStatus] = createSignal<GroupsStatus>("idle")
  const [error, setError] = createSignal<string>()
  const [sending, setSending] = createSignal(false)

  let controller: AbortController | undefined
  let timer: ReturnType<typeof setInterval> | undefined

  async function refresh() {
    controller?.abort()
    controller = new AbortController()
    setStatus("loading")
    try {
      const view = await fetchMailbox(input.sessionID(), controller.signal)
      setGroups(view.groups)
      setMessages(view.messages)
      setStatus("ready")
      setError(undefined)
    } catch (cause) {
      if (controller.signal.aborted) return
      setStatus("error")
      setError(cause instanceof Error ? cause.message : String(cause))
    }
  }

  function watch(on: boolean) {
    if (timer) clearInterval(timer)
    timer = undefined
    if (!on) return
    timer = setInterval(() => void refresh(), 4000)
  }

  function select(id: string | undefined) {
    setSelected(id)
    watch(id !== undefined)
    if (id !== undefined) void refresh()
  }

  function close() {
    watch(false)
    controller?.abort()
    setSelected(undefined)
  }

  async function send(group: string, performative: Performative, text: string) {
    if (!text.trim()) return
    setSending(true)
    try {
      await sendAgentMessage(input.sessionID(), { group, performative, text })
      await refresh()
    } finally {
      setSending(false)
    }
  }

  const rows = createMemo<GroupRow[]>(() => groupRows(groups(), messages()))
  const selectedGroup = createMemo(() => rows().find((row) => row.id === selected()))
  const log = createMemo<MessageRow[]>(() =>
    messageRows(messages().filter((message) => message.group === selected())),
  )

  onCleanup(() => {
    watch(false)
    controller?.abort()
  })

  return { rows, log, selected, selectedGroup, status, error, sending, refresh, select, close, send }
}
