import type { AgentNode } from "./agents"
import type { ChatState, ChatStatus, StreamMessage } from "./stream"
// Type seulement : `domain/` ne dépend pas de `ui/` à l'exécution, l'import est effacé à la compilation.
import type { IconName } from "../ui/icons"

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

/**
 * Les descendants, parents avant enfants — l'ordre de lecture d'un arbre déplié.
 *
 * `rootId` est le parent **réel** des nœuds de profondeur 0 : sans lui, une arête racine→enfant
 * n'aurait pas de `from` et la carte perdrait le premier couple de chaque branche. Absent = pas de
 * racine connue (projection pure d'un sous-arbre).
 */
export function subagentRows(nodes: readonly AgentNode[], rootId?: string): SubagentRow[] {
  const rows: SubagentRow[] = []
  const walk = (list: readonly AgentNode[], depth: number, parentId?: string) => {
    for (const node of list) {
      rows.push({ id: node.id, agent: node.agent, title: node.title, depth, parentId })
      walk(node.children, depth + 1, node.id)
    }
  }
  walk(nodes, 0, rootId)
  return rows
}

/** Le nœud d'une session, ou `undefined` si elle n'est pas un descendant de la racine affichée. */
export function subagentRow(rows: readonly SubagentRow[], id: string): SubagentRow | undefined {
  return rows.find((row) => row.id === id)
}

/** Les deux vues de la feuille, dans l'ordre de la bascule. */
export type SubagentsView = "list" | "map" | "groups"

export const SUBAGENTS_VIEWS: readonly SubagentsView[] = ["list", "map", "groups"]

export function isSubagentsView(value: unknown): value is SubagentsView {
  return value === "list" || value === "map" || value === "groups"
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

/**
 * L'icône de tête d'une rangée d'agent (`D-0031`).
 *
 * Une table **mot-clé → icône**, bornée à l'union `IconName` : aucun dessin nouveau, aucun nom
 * inventé. L'ordre de la table est la précédence — `web-explorer` se lit comme une recherche, pas
 * comme un bâtisseur. Un nom qui ne dit rien retombe sur `bot` : une rangée sans icône casserait
 * l'alignement de la liste, et l'absence n'est pas une information ici.
 */
const AGENT_ICONS: ReadonlyArray<readonly [readonly string[], IconName]> = [
  [["explor", "search", "inspect", "grep", "scout"], "search"],
  [["verif", "qa", "review", "test", "audit", "check"], "shield"],
  [["build", "executor", "implement", "coder", "engineer", "fix"], "square-terminal"],
  [["plan", "spec", "orchestr", "architect", "design"], "workflow"],
  [["doc", "writ", "prose", "report"], "file-text"],
  [["map", "diagram", "graph"], "grid"],
]

export function agentIcon(agent: string): IconName {
  const name = agent.toLowerCase()
  for (const [keywords, icon] of AGENT_ICONS) {
    if (keywords.some((keyword) => name.includes(keyword))) return icon
  }
  return "bot"
}

/**
 * La teinte d'un agent, **si** la configuration en porte une couleur CSS.
 *
 * La configuration accepte deux formes (`config/agent.ts` : `#RRGGBB` ou `primary`, `success`, …).
 * Seule la première est une couleur : un littéral de thème n'est pas une valeur CSS, et l'écrire
 * dans `--agent-hue` remplacerait le repli par une valeur invalide. Tout le reste rend `undefined`,
 * donc le nom garde `--text-2` — aucune teinte n'est inventée (`D-0031`, `AC-4`).
 */
const AGENT_HEX = /^#[0-9a-fA-F]{6}$/

export type AgentColorSource = { name: string; color?: string }

export function agentHue(agents: readonly AgentColorSource[], agent: string): string | undefined {
  const color = agents.find((entry) => entry.name === agent)?.color
  return color && AGENT_HEX.test(color) ? color : undefined
}

/**
 * Le **contexte** du dernier tour assistant : ce qui est entré dans la fenêtre du modèle, et non ce qui
 * en est sorti. `input + cache.read + cache.write`, lu sur le dernier message qui porte ces mesures.
 *
 * `undefined` quand le serveur ne les donne pas : la carte omet alors le volume. Afficher `output +
 * reasoning` sous le mot « context » serait un faux chiffre — c'est exactement le défaut corrigé.
 */
export function contextTokens(messages: readonly StreamMessage[]): number | undefined {
  for (let index = messages.length - 1; index >= 0; index--) {
    const message = messages[index]
    if (message.role !== "assistant" || !message.tokens) continue
    const { input, cacheRead, cacheWrite } = message.tokens
    if (input === undefined && cacheRead === undefined && cacheWrite === undefined) continue
    const total = (input ?? 0) + (cacheRead ?? 0) + (cacheWrite ?? 0)
    return total > 0 ? total : undefined
  }
  return undefined
}

/**
 * L'identité des rangées survit à une recomposition de l'arbre.
 *
 * `agentTree`/`subagentRows` recréent chaque objet à chaque sondage (4 s) ; `<For>` de Solid compare
 * par **référence**, donc toutes les rangées seraient remplacées — et une rangée qui n'a pas changé
 * perdrait son nœud DOM. On rend l'ancien objet quand ses champs sont identiques.
 */
export function keepRows(previous: readonly SubagentRow[], next: readonly SubagentRow[]): SubagentRow[] {
  const known = new Map(previous.map((row) => [row.id, row]))
  return next.map((row) => {
    const old = known.get(row.id)
    return old &&
      old.agent === row.agent &&
      old.title === row.title &&
      old.depth === row.depth &&
      old.parentId === row.parentId
      ? old
      : row
  })
}

/** Un couple parent→enfant de la carte, matérialisé par une arête réelle (pas seulement `data-parent`). */
export type EdgePair = { from: string; to: string }

/** Une arête par nœud : `from` est son `parentID` réel, y compris la racine qui n'est pas un nœud. */
export function edgePairs(rows: readonly SubagentRow[]): EdgePair[] {
  return rows.flatMap((row) => (row.parentId ? [{ from: row.parentId, to: row.id }] : []))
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

/** Les messages d'un agent, indexés par identifiant — ce que la carte reçoit déjà digéré. */
export type AgentMessages = ReadonlyMap<string, readonly StreamMessage[]>

/**
 * Un **sommet source** de la carte RAG (`D-0034`) : identité stable, libellé, usages cumulés.
 *
 * L'identité est le libellé préfixé : c'est la seule clé dont dispose une source
 * (`SourceCount` n'a pas d'identifiant), et la préfixer évite qu'un nom de fichier heurte un
 * identifiant de session dans une table de positions commune. `agents` nomme les agents qui l'ont
 * lue, dans l'ordre des rangées : une source partagée se place près du premier d'entre eux, sans
 * dupliquer le sommet — un libellé, un sommet.
 */
export type SourceNode = { id: string; label: string; count: number; agents: readonly string[] }

const SOURCE_PREFIX = "source:"

export function sourceNodeId(name: string): string {
  return SOURCE_PREFIX + name
}

export function sourceNodes(rows: readonly SubagentRow[], messages: AgentMessages, limit = 4): SourceNode[] {
  const byLabel = new Map<string, { count: number; agents: string[] }>()
  for (const row of rows) {
    for (const source of dominantSources(messages.get(row.id) ?? [], limit)) {
      const entry = byLabel.get(source.name) ?? { count: 0, agents: [] }
      entry.count += source.count
      if (!entry.agents.includes(row.id)) entry.agents.push(row.id)
      byLabel.set(source.name, entry)
    }
  }
  return [...byLabel.entries()]
    .map(([label, entry]) => ({ id: sourceNodeId(label), label, count: entry.count, agents: entry.agents }))
    .sort((a, b) => a.label.localeCompare(b.label))
}

/**
 * Une arête de **récupération** par couple (agent, source) : ce que l'agent a réellement lu.
 *
 * `limit` borne les sources par agent, comme `dominantSources` : la carte affiche les sources qu'elle
 * nomme, et une arête vers un sommet non affiché serait une arête fantôme.
 */
export function retrievalEdges(rows: readonly SubagentRow[], messages: AgentMessages, limit = 4): EdgePair[] {
  return rows.flatMap((row) =>
    dominantSources(messages.get(row.id) ?? [], limit).map((source) => ({
      from: row.id,
      to: sourceNodeId(source.name),
    })),
  )
}

/** L'ancre de la carte : la session courante, distincte des sous-agents (`D-0028`). */
export type MapRoot = { id: string; agent?: string; title?: string; status?: string }

/**
 * Le sommet racine d'une carte : identifiant, agent réellement employé, titre et statut.
 *
 * Le statut est calculé **ici**, pas dans `Thread` : la règle de permission appartient au tiroir
 * (ADR-017 §H L3), et l'écran ne doit pas relire `permissions`/`questions` pour colorer une ancre.
 */
export function mapAnchor(id: string, title: string | undefined, state: ChatState, busy: boolean): MapRoot {
  const lastUser = [...state.order]
    .reverse()
    .map((key) => state.messages[key])
    .find((message) => message?.role === "user")
  const status = busy ? "working" : state.permissions.length > 0 || state.questions.length > 0 ? "blocked" : ""
  return { id, title, agent: lastUser?.agent, status }
}