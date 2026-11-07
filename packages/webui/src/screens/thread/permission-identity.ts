import type { IconName } from "../../ui/icons"

/**
 * L'identité d'une **demande de permission**, par domaine — la matière de `PermissionCard`.
 *
 * Pourquoi ce module : la carte affichait `<p>{request.permission}</p>`, c'est-à-dire le nom technique
 * du domaine (`bash`, `edit`). Un utilisateur devait donc traduire « bash » en « on me demande de
 * lancer une commande ». Or c'est exactement la question à laquelle il doit répondre pour décider :
 * autoriser sans comprendre quoi autoriser est le vrai danger d'une permission.
 *
 * Les domaines ne sont pas devinés : ils sont **mesurés** dans `packages/opencode/src` le 2026-11-07 —
 * `bash`, `read`, `edit` (partagé par write/edit/apply_patch), `task`, `todowrite`,
 * `external_directory`, `doom_loop`, `question`, `plan_enter`, `plan_exit`,
 * `workflow_tool_approval`, et le joker `*`.
 *
 * Ce que ce module ne fait pas : décider des couleurs. L'accent reste réservé à l'erreur (ADR-013), et
 * refuser n'est pas une faute — la teinte vient du CSS, pas d'ici.
 */

type Domain = {
  icon: IconName
  /** La question, en clair : ce que l'agent demande de faire. */
  label: string
  /** Ce que signifient concrètement les `patterns` de ce domaine, au singulier. */
  unit: string
  /** Le pluriel, quand il ne suit pas la règle du `+s`. */
  unitPlural?: string
}

const DOMAINS: Readonly<Record<string, Domain>> = {
  bash: { icon: "terminal", label: "Run a command", unit: "command" },
  read: { icon: "search", label: "Read a file", unit: "path", unitPlural: "paths" },
  edit: { icon: "pencil", label: "Edit a file", unit: "path", unitPlural: "paths" },
  task: { icon: "bot", label: "Start a sub-agent", unit: "agent" },
  todowrite: { icon: "list", label: "Update the task list", unit: "list" },
  external_directory: { icon: "folder", label: "Reach outside the workspace", unit: "directory", unitPlural: "directories" },
  doom_loop: { icon: "refresh", label: "Repeat an action", unit: "tool" },
  question: { icon: "shield", label: "Answer the agent", unit: "question" },
  plan_enter: { icon: "list", label: "Switch to plan mode", unit: "step" },
  plan_exit: { icon: "list", label: "Leave plan mode", unit: "step" },
  workflow_tool_approval: { icon: "grid", label: "Approve a workflow tool", unit: "tool" },
}

/**
 * L'inconnu a sa propre identité plutôt que rien : `shield` et « Permission required ». Une carte
 * sans icône ni question se lit comme un défaut de rendu, et c'est le pire moment pour douter de
 * l'interface puisqu'on est en train d'accorder un droit.
 */
const FALLBACK: Domain = { icon: "shield", label: "Permission required", unit: "item" }

function domain(permission: string): Domain {
  return DOMAINS[permission.toLowerCase()] ?? FALLBACK
}

export function permissionIcon(permission: string): IconName {
  return domain(permission).icon
}

export function permissionLabel(permission: string): string {
  return domain(permission).label
}

/**
 * La portée : ce sur quoi le droit s'exerce. Une demande sans sa portée ne se décide pas — « autoriser »
 * sans savoir sur quoi est un clic à l'aveugle.
 *
 * Le compte zéro est un cas réel et il se dit : une demande qui ne liste aucun motif n'autorise pas
 * « rien », elle autorise sans restriction nommée. On l'écrit plutôt que d'afficher « 0 paths », qui se
 * lirait comme un refus.
 */
export function permissionScope(permission: string, count: number): string {
  if (count === 0) return "no scope given"
  const { unit, unitPlural } = domain(permission)
  if (count === 1) return `1 ${unit}`
  return `${count} ${unitPlural ?? `${unit}s`}`
}

/** Le domaine est-il connu ? Sert aux tests et au diagnostic, jamais au rendu. */
export function isKnownPermission(permission: string): boolean {
  return permission.toLowerCase() in DOMAINS
}
