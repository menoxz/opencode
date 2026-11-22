import type { StepPart } from "../../domain/stream"
import type { IconName } from "../../ui/icons"
import { isServerTool, serverObject, serverVerb } from "./step-mcp"

/**
 * L'identité d'une sortie d'outil — les décisions de `docs/web-ui/IDENTITE-SORTIES-OUTILS.md`
 * rendues exécutables, et **pures** : aucune dépendance à Solid, donc testables sans DOM.
 *
 * Trois choix, et leur raison :
 *  - **l'icône est une famille**, jamais un outil : cinquante outils, sept familles lisibles, et
 *    l'inconnu garde une icône (`puzzle`) parce qu'une ligne sans icône se lit comme un défaut ;
 *  - **le nom exact gagne sur le préfixe** : `tasks` (catalogue) tombait dans la famille `task`
 *    (délégation) à cause de `includes`, et deux outils que tout oppose partageaient la même icône ;
 *  - **le titre est un verbe et son objet** : « runs · bun test » se lit, « bash · Run tests » demande
 *    de traduire un nom d'outil. L'état et la durée restent la propriété de la ligne.
 *
 * Les fiches ont déjà tranché les trois niveaux de donnée : primaire en ligne, secondaire au
 * dépliage, tertiaire jamais. Ce module ne produit que le primaire — le reste est dans `StepLine`.
 */

/** Familles par nom exact. Priment sur les préfixes : voir `tasks` ci-dessus. */
const EXACT_FAMILY: Readonly<Record<string, IconName>> = {
  task: "bot",
  tasks: "list",
  "tasks-store": "list",
  "terminal-output": "terminal",
  "subagent-summary": "bot",
  "workspace-handoff": "bot",
  "mcp-websearch": "globe",
  "skill_search": "search",
  skill: "list",
  "turn_plan": "list",
  planning: "list",
  "goal-contract": "list",
  "session-info": "sliders",
  mcp: "grid",
  compact: "archive",
  environment: "image",
  jev: "bot",
  question: "shield",
}

/**
 * Familles par préfixe, dans l'ordre. Une famille ajoutée ici doit exister dans `ui/icons.tsx` :
 * `mcp`, `compact`, `environment` et `session-info` tombaient tous dans `puzzle` avant le 2026-11-07,
 * c'est-à-dire que la moitié du harnais avait l'icône « inconnu ».
 */
const FAMILIES: ReadonlyArray<readonly [readonly string[], IconName]> = [
  [["bash", "shell"], "square-terminal"],
  [["pty", "exec"], "terminal"],
  [["read", "grep", "glob", "inspect", "lsp", "find", "search"], "search"],
  [["edit", "write", "patch", "multiedit", "apply"], "pencil"],
  [["fetch", "web", "browser", "http"], "globe"],
  [["subagent", "agent", "delegate"], "bot"],
  [["todo", "plan", "goal"], "list"],
  [["question", "permission", "ask", "confirm"], "shield"],
]

export function toolFamily(tool: string): IconName {
  const name = tool.toLowerCase()
  const exact = EXACT_FAMILY[name]
  if (exact) return exact
  for (const [prefixes, icon] of FAMILIES) {
    if (prefixes.some((prefix) => name.includes(prefix))) return icon
  }
  return "puzzle"
}

/**
 * Le verbe de la ligne. Trois mots au maximum, au présent : c'est ce qui a été **fait**, pas le nom
 * de la fonction qui l'a fait. L'inconnu garde « runs » plutôt que rien.
 */
const VERBS: Readonly<Record<string, string>> = {
  read: "reads",
  glob: "finds",
  grep: "searches",
  "search-index": "searches",
  /* « Explorer » plutôt que « inspects » (demande du 2026-11-07) : c'est le nom que l'utilisateur
     reconnaît pour ce lot de lectures groupées, et « inspects » ne disait pas qu'il parcourt plusieurs
     fichiers à la fois. Le mot est en français, contrairement au reste de la table — c'est un choix
     assumé de l'utilisateur, pas une incohérence laissée par accident. */
  inspect_batch: "Explorer",
  lsp: "inspects",
  write: "writes",
  edit: "edits",
  apply_patch: "patches",
  bash: "runs",
  shell: "runs",
  "terminal-output": "reads",
  tasks: "lists",
  todo: "lists",
  question: "asks",
  jev: "asks",
  task: "delegates",
  subagent: "lists",
  "subagent-summary": "summarizes",
  "workspace-handoff": "hands off",
  skill: "loads",
  skill_search: "searches",
  webfetch: "fetches",
  websearch: "searches",
  "mcp-websearch": "searches",
  mcp: "calls",
  compact: "compacts",
  environment: "observes",
  "session-info": "inspects",
  planning: "plans",
  turn_plan: "plans",
  "goal-contract": "contracts",
}

export function toolVerb(tool: string): string {
  // L'inconnu garde « runs » plutôt que rien — sauf un outil **de serveur** (`web-browser_…`), dont
  // le nom porte lui-même le verbe : mesuré, 900+ appels MCP s'affichaient « runs » et rien d'autre.
  return VERBS[tool.toLowerCase()] ?? serverVerb(tool) ?? "runs"
}

/**
 * L'objet de la ligne : ce sur quoi l'outil a agi.
 *
 * Deux nettoyages (demande du 2026-11-07) :
 *  - **le préfixe technique est retiré** : le serveur titre souvent ses sorties par le nom de l'outil
 *    (`inspect_batch: 8 action(s), 0 error(s)…`). Or le verbe dit déjà en clair ce qui s'est passé :
 *    le préfixe n'ajoutait qu'un identifiant à lire, dans une ligne qui doit se comprendre d'un regard ;
 *  - **certains titres ne font que répéter la métrique** : pour un lot, `8 action(s), 0 error(s), 0
 *    empty, 0 skipped` est exactement ce qu'affiche déjà `stepMetric` (`8 actions`). La ligne n'a donc
 *    pas d'objet et se lit « Explorer · 8 actions ».
 */
const NO_OBJECT = new Set(["inspect_batch"])

export function stepObject(step: Pick<StepPart, "tool" | "title" | "input">): string {
  if (NO_OBJECT.has(step.tool.toLowerCase())) return ""
  const title = stripToolPrefix(step.tool, step.title.trim())
  const named = title.length > 0 && title.toLowerCase() !== step.tool.toLowerCase()
  // Le garde de longueur ne vise que les outils **de serveur** : c'est là que le titre est une charge
  // utile recopiée (`evaluate_script` envoyait le corps du script). Un chemin de fichier long reste un
  // titre légitime pour `edit` / `write` (mesuré : 61 caractères sur `DeliverablePicker.tsx`).
  if (named && (!isServerTool(step.tool) || usableTitle(title))) return title
  // Un outil de serveur n'a souvent **aucun titre** : la dérivation du nom donne « script », stable.
  const derived = serverObject(step.tool)
  if (derived) return derived
  const input = step.input?.trim() ?? ""
  if (input.length > 0) return input
  // Un outil inconnu n'a pas de nom lisible : recopier son identifiant (`mystery_tool`) serait du
  // jargon (`AC-8`), et le verbe suffit. `glob`, `read`, `web-browser_…` restent nommés.
  return knownTool(step.tool) ? step.tool : ""
}

/** Le nom est-il un mot du produit, donc lisible tel quel dans la ligne ? */
function knownTool(tool: string): boolean {
  const name = tool.toLowerCase()
  if (name in VERBS || name in EXACT_FAMILY || isServerTool(tool)) return true
  return FAMILIES.some(([prefixes]) => prefixes.some((prefix) => name.includes(prefix)))
}

/**
 * Un titre de serveur n'est repris que s'il **tient sur une ligne courte** : c'est la seule règle qui
 * sépare un titre écrit pour être lu (`snapshot`) d'une charge utile recopiée
 * (`() => { const rail = … }`). Seuil mesuré sur les titres réels des serveurs MCP.
 */
function usableTitle(title: string): boolean {
  return title.length <= 48 && !title.includes("\n")
}

/** Retire le `nom_outil:` qui ouvre souvent le titre fourni par le serveur. */
function stripToolPrefix(tool: string, title: string): string {
  const prefix = `${tool.toLowerCase()}:`
  return title.toLowerCase().startsWith(prefix) ? title.slice(prefix.length).trim() : title
}

/**
 * Le message d'échec, **en ligne et non replié**. C'est la règle 4 des fiches : l'échec garde son
 * message exact, parce que c'est la donnée que l'utilisateur recopie dans une recherche. Il est borné
 * ici (une ligne, 120 caractères) ; le texte intégral reste dans le bloc de sortie.
 */
export function stepFailure(step: Pick<StepPart, "state" | "output">): string | undefined {
  if (step.state !== "failed") return undefined
  const first = (step.output ?? "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.length > 0)
  if (!first) return "failed without a message"
  return first.length > 120 ? `${first.slice(0, 117)}…` : first
}

/**
 * Ce que le bloc de sortie contient, ou `undefined` s'il ne doit pas exister : une exécution encore en
 * cours n'a pas de sortie, et afficher un bloc vide pendant qu'elle tourne est un mensonge.
 *
 * Une sortie vide **se dit** (règle 5) : une ligne silencieuse se lit comme un bug, alors qu'un `grep`
 * qui ne trouve rien est une information.
 */
export function stepOutput(
  step: Pick<StepPart, "state" | "output" | "tool">,
): { text: string; empty: boolean } | undefined {
  if (step.state === "pending" || step.state === "running") return undefined
  const text = (step.output ?? "").trim()
  if (text.length > 0) return { text, empty: false }
  if (step.state === "failed") return undefined
  return { text: `${toolVerb(step.tool)} nothing`, empty: true }
}

/**
 * La **métrique primaire** du domaine : le seul chiffre qui se lise au repos, à droite de l'objet.
 *
 * Chaque ligne vient d'un champ réellement envoyé par le serveur (`domain/step-meta.ts`), et le
 * domaine qui n'a pas de compteur vérifiable n'en reçoit pas — `read` par exemple, dont `loaded` est
 * un tableau et `preview` le début du contenu. Afficher « 0 » là où l'on ne sait rien serait un
 * mensonge plus coûteux que l'absence.
 *
 * Rien pour un `bash` dont le code de sortie est 0 : le mot d'état (`done`) le dit déjà, et un
 * `exit 0` sur chaque ligne d'un fil de quarante étapes est du bruit.
 */
export function stepMetric(step: Pick<StepPart, "tool" | "state" | "meta">): string | undefined {
  const meta = step.meta
  if (!meta) return undefined
  const tool = step.tool.toLowerCase()
  const parts: string[] = []

  if (meta.exit !== undefined && meta.exit !== 0) parts.push(`exit ${meta.exit}`)

  if (meta.count !== undefined && /glob|find/.test(tool)) {
    parts.push(meta.count === 1 ? "1 file" : `${meta.count} files`)
  }
  if (meta.count !== undefined && /grep/.test(tool)) {
    parts.push(meta.count === 1 ? "1 match" : `${meta.count} matches`)
  }

  if (meta.exists === false && /write|edit|patch/.test(tool)) parts.push("created")
  if (meta.exists === true && /write|edit|patch/.test(tool)) parts.push("overwritten")

  if (meta.actions !== undefined && /inspect|batch/.test(tool)) {
    parts.push(meta.actions === 1 ? "1 action" : `${meta.actions} actions`)
  }
  if (meta.failed !== undefined && meta.failed > 0) {
    parts.push(meta.failed === 1 ? "1 failed" : `${meta.failed} failed`)
  }
  if (meta.empty !== undefined && meta.empty > 0) {
    parts.push(meta.empty === 1 ? "1 empty" : `${meta.empty} empty`)
  }

  if (meta.answers !== undefined && /question/.test(tool)) {
    parts.push(meta.answers === 1 ? "1 answer" : `${meta.answers} answers`)
  }

  if (meta.truncated === true) parts.push("truncated")

  return parts.length > 0 ? parts.join(" · ") : undefined
}
