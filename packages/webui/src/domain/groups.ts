/**
 * Projection pure du journal de groupe — ce que l'écran montre, et à quelle densité.
 *
 * Aucun DOM, aucun transport : `messageRows` reçoit des messages bruts et rend des lignes prêtes à
 * peindre. Une partie qui déciderait d'un libellé ou d'un regroupement violerait la règle du paquet
 * (« le rendu ne décide pas »).
 *
 * Référence : `docs/agent-groups-ux.md` §1 (vocabulaire), §3 (densité), §4 (états).
 */

export type Performative =
  | "request"
  | "query"
  | "propose"
  | "inform"
  | "agree"
  | "refuse"
  | "cancel"
  | "failure"
  | "not-understood"

export type MessageState = "queued" | "delivered" | "read" | "answered" | "expired" | "failed"

export type Member = { id: string; agent?: string; title?: string }

export type Group = {
  id: string
  owner: string
  name?: string
  members: Member[]
  created: number
}

export type Message = {
  id: string
  source: string
  sourceAgent?: string
  receiver: string
  performative: Performative
  group?: string
  conversation?: string
  subject?: string
  inReplyTo?: string
  hops: number
  seq: number
  state: MessageState
  text?: string
  created: number
}

/** Le vocabulaire affiché : jamais le nom FIPA, jamais le mot du harnais. */
export const VERBS: Record<Performative, string> = {
  request: "asked",
  query: "asked",
  propose: "proposed",
  inform: "reported",
  agree: "accepted",
  refuse: "declined",
  cancel: "stopped",
  failure: "failed",
  "not-understood": "failed",
}

export const LABELS: Record<Performative, string> = {
  request: "request",
  query: "question",
  propose: "proposal",
  inform: "update",
  agree: "accepted",
  refuse: "declined",
  cancel: "stopped",
  failure: "error",
  "not-understood": "error",
}

export function verbOf(performative: Performative): string {
  return VERBS[performative]
}

export function labelOf(performative: Performative): string {
  return LABELS[performative]
}

/** Une question sans réponse est la seule chose qui doit attirer l'œil (§3, §4). */
export function attention(message: Message): boolean {
  return message.performative === "query" && message.state !== "answered" && message.state !== "expired"
}

export type MessageRow = {
  id: string
  agent: string
  verb: string
  label: string
  performative: Performative
  text: string
  state: MessageState
  at: number
  attention: boolean
  /** Nombre de mises à jour regroupées sur cette ligne (≥ 1). */
  count: number
}

const BURST_MS = 60_000
export const EMPTY_TEXT = "no text"

export function agentName(message: Pick<Message, "source" | "sourceAgent">): string {
  return message.sourceAgent ?? "agent"
}

/**
 * Lignes du journal, dans l'ordre `seq`.
 *
 * Une rafale d'`inform` du même agent dans la même minute tient sur **une** ligne (`3 updates`) :
 * le volume est le risque de ce canal, pas le manque d'information.
 */
export function messageRows(messages: readonly Message[]): MessageRow[] {
  const ordered = [...messages].sort((a, b) => a.seq - b.seq)
  const rows: MessageRow[] = []

  for (const message of ordered) {
    if (message.performative === "inform" && message.state !== "failed") {
      const previous = rows.at(-1)
      const sameAgent = previous !== undefined && previous.agent === agentName(message)
      const close = previous !== undefined && message.created - previous.at <= BURST_MS
      if (previous && previous.performative === "inform" && sameAgent && close) {
        previous.count += 1
        previous.at = message.created
        previous.id = message.id
        rows[rows.length - 1] = previous
        continue
      }
    }
    rows.push({
      id: message.id,
      agent: agentName(message),
      verb: verbOf(message.performative),
      label: labelOf(message.performative),
      performative: message.performative,
      text: message.text?.trim() ? message.text : EMPTY_TEXT,
      state: message.state,
      at: message.created,
      attention: attention(message),
      count: 1,
    })
  }

  return rows
}

export type GroupRow = {
  id: string
  name: string
  agents: number
  attention: number
  last?: number
}

/** Lignes de la vue `Groups` : nom humain, nombre d'agents, demandes en attente, dernière activité. */
export function groupRows(groups: readonly Group[], messages: readonly Message[]): GroupRow[] {
  return groups
    .map((group) => {
      const scoped = messages.filter((message) => message.group === group.id)
      return {
        id: group.id,
        name: group.name?.trim() ? group.name : "Untitled group",
        agents: group.members.length,
        attention: scoped.filter(attention).length,
        last: scoped.length > 0 ? Math.max(...scoped.map((message) => message.created)) : undefined,
      }
    })
    .sort((a, b) => (b.last ?? 0) - (a.last ?? 0))
}

/** Un résumé d'une ligne : `3 agents · 1 needs answer`. */
export function groupSummary(row: GroupRow): string {
  const agents = row.agents === 1 ? "1 agent" : `${row.agents} agents`
  return row.attention > 0 ? `${agents} · ${row.attention} needs answer` : agents
}

/** « 3 updates » plutôt que trois lignes. */
export function messageLabel(row: MessageRow): string {
  return row.count > 1 ? `${row.count} updates` : row.label
}
