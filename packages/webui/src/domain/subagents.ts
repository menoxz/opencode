import type { AgentNode } from "./agents"
import type { ChatStatus, StreamMessage } from "./stream"

/**
 * Ce que la vue **Sub-agents** projette d'un arbre déjà construit (`domain/agents.ts`).
 *
 * Ce fichier ne décide ni de la hiérarchie ni de la lecture : l'arbre est filtré par
 * `agentTree(rootID, sessions)` (descendants seuls, cycles rompus), et une ligne n'est qu'une
 * **profondeur** ajoutée à un nœud. C'est ce qui rend la liste testable sans Solid ni DOM, et ce qui
 * interdit d'afficher un frère ou une session sans `parentID` dans la chaîne : ils ne sont pas dans
 * l'arbre, donc ils ne peuvent pas devenir une ligne.
 */

/** Une ligne de la vue Liste : un descendant, jamais la racine. */
export type SubagentRow = {
  id: string
  agent: string
  title: string
  /** 0 pour un enfant direct, 1 pour un petit-enfant, etc. */
  depth: number
  /** Le parent dans la chaîne — `undefined` n'arrive pas : un nœud rendu en a toujours un. */
  parentId?: string
}

/** Les descendants, parents avant enfants — l'ordre de lecture d'un arbre déplié. */
export function subagentRows(nodes: readonly AgentNode[]): SubagentRow[] {
  const rows: SubagentRow[] = []
  const walk = (list: readonly AgentNode[], depth: number, parentId?: string) => {
    for (const node of list) {
      rows.push({ id: node.id, agent: node.agent, title: node.title, depth, parentId })
      walk(node.children, depth + 1, node.id)
    }
  }
  walk(nodes, 0, undefined)
  return rows
}

/** Le nœud d'une session, ou `undefined` si elle n'est pas un descendant de la racine affichée. */
export function subagentRow(rows: readonly SubagentRow[], id: string): SubagentRow | undefined {
  return rows.find((row) => row.id === id)
}

/** Les deux vues de la feuille, dans l'ordre de la bascule. */
export type SubagentsView = "list" | "map"

export const SUBAGENTS_VIEWS: readonly SubagentsView[] = ["list", "map"]

export function isSubagentsView(value: unknown): value is SubagentsView {
  return value === "list" || value === "map"
}

/** Une demande invalide laisse la vue courante : un état inconnu ne fait pas disparaître la liste. */
export function nextSubagentsView(current: SubagentsView, requested: unknown): SubagentsView {
  return isSubagentsView(requested) ? requested : current
}

/**
 * L'état d'une ligne : le statut **de sa** session, et `blocked` quand elle attend une décision.
 *
 * `blocked` prime sur `busy` : une permission en attente est un travail arrêté sur l'humain, et
 * l'afficher comme « working » ferait croire qu'il suffit d'attendre. Le statut n'est jamais recopié
 * d'une ligne à l'autre — chaque ligne lit son propre état.
 */
export type RowState = ChatStatus | "blocked"

export function rowState(status: ChatStatus, blocked: boolean): RowState {
  return blocked ? "blocked" : status
}

/** Le mot visible d'un état. Le repos ne s'annonce pas : `idle` rend une chaîne vide. */
export function rowStateLabel(state: RowState): string {
  if (state === "blocked") return "blocked"
  if (state === "busy") return "working"
  if (state === "retry") return "retrying"
  return ""
}

/** Le total des jetons produits par un fil, ou `undefined` quand le serveur n'en a donné aucun. */
export function producedTokens(messages: readonly StreamMessage[]): number | undefined {
  let total = 0
  let seen = false
  for (const message of messages) {
    if (!message.tokens) continue
    seen = true
    total += message.tokens.output + message.tokens.reasoning
  }
  return seen && total > 0 ? total : undefined
}

/** Un volume lisible sans mot interne : `847`, `1.2k`, `3.4M`. Une mesure absente ne s'affiche pas. */
export function contextVolume(value: number | undefined): string {
  if (value === undefined || !Number.isFinite(value) || value <= 0) return ""
  if (value < 1000) return String(Math.round(value))
  if (value < 1_000_000) return `${(value / 1000).toFixed(1).replace(/\.0$/, "")}k`
  return `${(value / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`
}

/**
 * Les sources qu'un fil a réellement **lues** — dérivées des parts d'outil déjà projetées.
 *
 * Seuls les outils de lecture comptent : un `bash` a un `title` de commande, pas une source, et le
 * compter comme une preuve inventerait un fichier. Le classement est stable (nombre décroissant, puis
 * libellé) pour qu'une carte ne change pas d'ordre sans que la donnée change.
 */
const READ_TOOLS = new Set(["read", "grep", "glob", "inspect_batch"])

export type SourceCount = { name: string; count: number }

export function dominantSources(messages: readonly StreamMessage[], limit = 2): SourceCount[] {
  const counts = new Map<string, number>()
  for (const message of messages) {
    for (const part of message.parts) {
      if (part.kind !== "step" || !READ_TOOLS.has(part.tool)) continue
      const name = part.title.trim()
      if (name.length === 0) continue
      counts.set(name, (counts.get(name) ?? 0) + 1)
    }
  }
  return [...counts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
    .slice(0, Math.max(0, limit))
}
