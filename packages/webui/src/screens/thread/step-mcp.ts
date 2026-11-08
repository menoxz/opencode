/**
 * L'identité d'un outil **MCP** : il ne dit ni « bash » ni « edit », il dit `web-browser_evaluate_script`.
 *
 * Le défaut mesuré le 2026-11-08 : ces outils n'ont **aucun titre** côté serveur (relevé sur 900+
 * appels : `state.title` vide pour `web-browser_*` et `llm-memory-tool_*`), donc `stepObject` rendait
 * le nom brut et `toolVerb` tombait sur son inconnu — la ligne affichait « runs
 * web-browser_evaluate_script », c'est-à-dire rien.
 *
 * Ce module dérive les deux moitiés du **nom de l'outil lui-même**, sans table par outil : la
 * convention `<serveur>_<verbe>_<objet>` ou `<serveur>_<objet>_<verbe>` suffit, et un serveur MCP
 * ajouté demain se lit sans qu'on touche au code.
 */

/** Le segment d'espace de noms : un préfixe en tirets suivi d'un `_` (`web-browser_`, `agent-tools_`). */
const SERVER_PREFIX = /^[a-z0-9]+(?:-[a-z0-9]+)+_/i

/**
 * Les têtes de verbe, à la troisième personne — **verbes seulement**. Y mettre un nom
 * (`screenshot`, `status`) faisait lire `take_screenshot` comme « captures take » : le dernier segment
 * l'emporte, donc un nom qui s'y trouve dévore l'objet (mesuré avant correction).
 */
const STEMS: Readonly<Record<string, string>> = {
  evaluate: "evaluates",
  navigate: "navigates",
  take: "takes",
  select: "selects",
  upload: "uploads",
  press: "presses",
  click: "clicks",
  hover: "hovers",
  fill: "fills",
  type: "types",
  scroll: "scrolls",
  drag: "drags",
  resize: "resizes",
  reload: "reloads",
  ensure: "ensures",
  close: "closes",
  list: "lists",
  get: "gets",
  set: "sets",
  store: "stores",
  retrieve: "retrieves",
  update: "updates",
  delete: "deletes",
  search: "searches",
  discover: "discovers",
  cluster: "clusters",
  traverse: "traverses",
  consolidate: "consolidates",
  complete: "completes",
  create: "creates",
  edit: "edits",
  send: "sends",
  verify: "verifies",
  connect: "connects",
  restart: "restarts",
  launch: "launches",
  run: "runs",
  inspect: "inspects",
  observe: "observes",
  wait: "waits",
  probe: "probes",
  import: "imports",
  plan: "plans",
}

/**
 * Les têtes qui ne valent que **en premier segment** : ce sont des noms, pas des verbes
 * (`take_screenshot`, `browser_status`). Les autoriser en dernier segment produirait « captures take ».
 */
const FIRST_ONLY: Readonly<Record<string, string>> = {
  screenshot: "captures",
  snapshot: "inspects",
  status: "checks",
  health: "checks",
  whoami: "identifies",
}

function parts(tool: string): { server: string; pieces: string[] } | undefined {
  const name = tool.trim()
  if (name.length === 0) return undefined
  const prefix = SERVER_PREFIX.exec(name)
  const server = prefix ? prefix[0].replace(/_$/, "") : ""
  const rest = prefix ? name.slice(prefix[0].length) : name
  const pieces = rest.split("_").filter((piece) => piece.length > 0)
  if (pieces.length === 0) return undefined
  return { server, pieces }
}

/** `true` si le nom porte un espace de noms ou plusieurs segments — donc s'il vient d'un serveur. */
export function isServerTool(tool: string): boolean {
  const parsed = parts(tool)
  if (!parsed) return false
  return parsed.server.length > 0 || parsed.pieces.length > 1
}

/**
 * Le verbe. Convention MCP : **le dernier segment est l'action** (`memory_store`,
 * `graph_entity_search`), et à défaut le premier (`evaluate_script`, `take_screenshot`). Le segment
 * consommé comme verbe est retiré de l'objet, donc les deux moitiés ne répètent jamais le même mot.
 */
export function serverVerb(tool: string): string | undefined {
  const parsed = parts(tool)
  if (!parsed || !isServerTool(tool)) return undefined
  const last = parsed.pieces[parsed.pieces.length - 1]?.toLowerCase() ?? ""
  const first = parsed.pieces[0]?.toLowerCase() ?? ""
  return STEMS[last] ?? STEMS[first] ?? FIRST_ONLY[first] ?? undefined
}

/** L'objet : les segments qui ne sont pas le verbe. Sans reste, l'espace de noms sert d'objet. */
export function serverObject(tool: string): string | undefined {
  const parsed = parts(tool)
  if (!parsed || !isServerTool(tool)) return undefined
  const last = parsed.pieces[parsed.pieces.length - 1]?.toLowerCase() ?? ""
  const first = parsed.pieces[0]?.toLowerCase() ?? ""
  const rest = STEMS[last]
    ? parsed.pieces.slice(0, -1)
    : STEMS[first] || FIRST_ONLY[first]
      ? parsed.pieces.slice(1)
      : parsed.pieces
  const object = rest.join(" ").trim()
  if (object.length > 0) return object
  return parsed.server.length > 0 ? parsed.server : undefined
}
