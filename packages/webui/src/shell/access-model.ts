import {
  PERMISSION_ACTIONS,
  PERMISSION_ACTION_ONLY_TOOLS,
  PERMISSION_TOOLS,
  type PermissionAction,
  type PermissionRules,
  type PermissionTool,
} from "../transport/permission-config"
import { normalizeRule } from "../transport/permission-rule"

/**
 * Le **modèle** de la feuille du périmètre d'accès — pur : aucune réactivité, aucun DOM, aucune requête.
 *
 * C'est ici que se décide ce qu'une ligne dit, parce que trois cas se ressemblent à l'écran et ne se
 * règlent pas de la même façon :
 *  - l'outil a **une action** — scalaire, ou table dont le `*` porte l'action (`{ "*": "allow" }`) :
 *    la valeur courante s'affiche, et choisir en écrit une ;
 *  - l'outil a une **table de motifs nommés** (`bash: { "git *": "deny" }`) : la ligne dit l'action
 *    du `*` quand il y en a un, et combien de motifs la remplacent. Le taire serait exactement le
 *    mensonge qu'`AC-14` interdit ;
 *  - l'outil n'a **rien** : il suit le joker `*` s'il existe. On l'écrit « inherits », pas « unset ».
 *
 * Les libellés ne viennent pas du transport : un nom de clé (`grep`, `doom_loop`) est un mot du
 * schéma, pas une phrase. `permission-identity` sert le fil (« Run a command »), où la question porte
 * sur un geste ; ici la ligne nomme un **domaine réglable**, et cinq clés du schéma n'y ont pas
 * d'entrée — un repli « Permission required » dans une feuille de réglages serait faux.
 */

const LABELS: Readonly<Record<PermissionTool, string>> = {
  read: "Read files",
  edit: "Edit files",
  glob: "Find files by name",
  grep: "Search inside files",
  list: "List a folder",
  bash: "Run commands",
  task: "Start a sub-agent",
  external_directory: "Reach outside the workspace",
  todowrite: "Update the task list",
  question: "Answer the agent's question",
  webfetch: "Fetch a web page",
  websearch: "Search the web",
  repo_clone: "Clone a repository",
  repo_overview: "Read a repository's shape",
  lsp: "Ask the language server",
  doom_loop: "Repeat an action",
  skill: "Load a skill",
}

const ACTION_LABELS: Readonly<Record<PermissionAction, string>> = { ask: "Ask", allow: "Allow", deny: "Deny" }

const ACTION_WORDS: Readonly<Record<PermissionAction, string>> = { ask: "ask", allow: "allow", deny: "deny" }

const ACTION_ONLY = new Set<string>(PERMISSION_ACTION_ONLY_TOOLS)

/** Ce qu'une ligne affiche, déjà digéré — la feuille ne recalcule rien. */
export interface AccessRow {
  tool: PermissionTool
  label: string
  /** L'action effective de l'outil : le scalaire, ou le `*` d'une table. Absente sans `*`. */
  action?: PermissionAction
  /** La valeur du joker `*`, quand l'outil n'a pas de règle propre : c'est elle qui s'applique. */
  inherited?: PermissionAction
  /** Nombre de cibles d'une table `cible → action`, `*` exclu. Zéro : pas de motif nommé. */
  patterns: number
  /** Choisir une action **remplace** cette table : la ligne doit le dire. */
  isPatternTable: boolean
  /** L'outil n'accepte qu'une action : un motif n'y a pas de sens (`PERMISSION_ACTION_ONLY_TOOLS`). */
  actionOnly: boolean
}

export interface AccessGroup {
  key: "patterns" | "single"
  title: string
  note: string
  rows: AccessRow[]
}

export function actionLabel(action: PermissionAction): string {
  return ACTION_LABELS[action]
}

export function toolLabel(tool: PermissionTool): string {
  return LABELS[tool]
}

/** La valeur du joker `*` — la règle par défaut de tous les outils. */
export function globalAction(rules: PermissionRules): PermissionAction | undefined {
  const rule = rules["*"]
  return rule === undefined ? undefined : normalizeRule(rule).star
}

export function hasGlobal(rules: PermissionRules): boolean {
  return globalAction(rules) !== undefined
}

export function accessRows(rules: PermissionRules): AccessRow[] {
  const global = globalAction(rules)
  return PERMISSION_TOOLS.map((tool) => {
    const normalized = normalizeRule(rules[tool])
    const patterns = Object.keys(normalized.patterns).length
    return {
      tool,
      label: LABELS[tool],
      action: normalized.star,
      inherited: normalized.star === undefined && patterns === 0 ? global : undefined,
      patterns,
      isPatternTable: patterns > 0,
      actionOnly: ACTION_ONLY.has(tool),
    }
  })
}

/**
 * Deux groupes, dans l'ordre de fréquence : ce qu'on règle vraiment (commandes, fichiers, dossier
 * externe) d'abord, les interrupteurs d'un seul tenant ensuite. Un seul groupe obligerait à lire
 * dix-sept lignes pour trouver `bash`.
 */
export function accessGroups(rules: PermissionRules): AccessGroup[] {
  const rows = accessRows(rules)
  return [
    {
      key: "patterns",
      title: "Tools with patterns",
      note: "A rule here can name a command, a path or a target.",
      rows: rows.filter((row) => !row.actionOnly),
    },
    {
      key: "single",
      title: "Tools with one setting",
      note: "These take a single answer: ask, allow or deny.",
      rows: rows.filter((row) => row.actionOnly),
    },
  ]
}

/**
 * La valeur courante, en clair : « Allow », « Allow · 2 patterns », « 2 patterns », « Inherits
 * allow », « Not set ».
 *
 * Une table dont le `*` porte une action a donc **deux** informations, et les deux s'affichent :
 * l'action effective d'abord, les motifs nommés ensuite. N'en montrer qu'une laisserait croire que
 * `read` est simplement autorisé alors que onze motifs y dérogent.
 */
export function ruleSummary(row: AccessRow): string {
  const count = `${row.patterns} pattern${row.patterns === 1 ? "" : "s"}`
  if (row.isPatternTable && row.action) return `${actionLabel(row.action)} · ${count}`
  if (row.action) return actionLabel(row.action)
  if (row.isPatternTable) return count
  if (row.inherited) return `Inherits ${ACTION_WORDS[row.inherited]}`
  return "Not set"
}

/** L'avertissement d'une table de motifs — absent quand il n'y a rien à remplacer. */
export function patternNote(row: AccessRow): string | undefined {
  if (!row.isPatternTable) return undefined
  const count = `${row.patterns} per-target rule${row.patterns === 1 ? "" : "s"}`
  return `Choosing an action replaces this tool's ${count} with one setting for the whole tool.`
}

/** L'avertissement du joker `*` — il n'est pas un défaut implicite, c'est une règle écrite. */
export function globalNote(rules: PermissionRules): string | undefined {
  const global = globalAction(rules)
  if (!global) return undefined
  return `Every tool without its own rule uses ${ACTION_WORDS[global]}. Setting a tool here leaves that default in place.`
}

/** Une valeur déjà en place ne s'écrit pas : c'est la feuille qui s'en sert, pas le transport. */
export function isCurrent(row: AccessRow, action: PermissionAction): boolean {
  return row.action === action
}

/** L'ordre des trois issues est celui du schéma : `ask`, `allow`, `deny`. */
export const ACCESS_ACTIONS = PERMISSION_ACTIONS
