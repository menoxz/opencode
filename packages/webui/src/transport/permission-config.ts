import { getJSON, patchJSON, TransportError } from "./client"

/**
 * Le **périmètre d'accès** — `config.permission` : le lire, et écrire une valeur pour un outil.
 *
 * Surface : `GET /config` → champ `permission`, `PATCH /config` → corps `{ permission: … }`
 * (`packages/opencode/src/server/routes/instance/httpapi/groups/config.ts:16-29`, `config.update`,
 * payload `Config.Info`). `/config` est proxifié par `vite.config.ts:16` (`API_PREFIXES`) — sans quoi
 * Vite rendrait `index.html` avec un **200** et le client lèverait `Expected JSON`.
 *
 * Trois choix, chacun contre une erreur possible :
 *  - **Aucune clé inventée.** Les outils sont ceux que le schéma serveur déclare nommément
 *    (`packages/opencode/src/config/permission.ts:17-35`). Le schéma tolère aussi une clé libre
 *    (`Schema.Record(Schema.String, Rule)`, ligne 36) pour les outils de plugin : cette couche
 *    n'écrit pas hors de la liste, sinon une faute de frappe créerait une règle inerte au lieu
 *    d'une erreur visible.
 *  - **Le corps envoyé ne porte que la clé modifiée.** Le serveur fusionne en profondeur avec
 *    `<dossier>/config.json` (`packages/opencode/src/config/config.ts:991-997`) : renvoyer l'objet
 *    `permission` entier figerait dans ce fichier les valeurs héritées de la configuration globale.
 *  - **La réponse du `PATCH` n'est pas la preuve.** On relit `GET /config` et on compare à l'état
 *    attendu : un serveur qui remplacerait l'objet au lieu de le fusionner répondrait `200` en ayant
 *    effacé les autres règles, et rien dans le corps de la réponse ne le dirait.
 *
 * Une **lecture** qui échoue lève (`TransportError`) : c'est une panne, pas un état d'écran. Une
 * **écriture** refusée rend un résultat typé : c'est une issue que la feuille de réglages doit
 * afficher sans casser l'écran — et le message porte toujours la méthode, le chemin et le statut.
 */

/** `PermissionActionConfig` (`packages/sdk/js/src/v2/gen/types.gen.ts:1025`). */
export const PERMISSION_ACTIONS = ["ask", "allow", "deny"] as const
export type PermissionAction = (typeof PERMISSION_ACTIONS)[number]

/**
 * Les clés que le schéma serveur nomme (`config/permission.ts:17-35`), dans son ordre — un relevé,
 * pas une liste choisie. `doom_loop` y figure comme les autres.
 */
export const PERMISSION_TOOLS = [
  "read",
  "edit",
  "glob",
  "grep",
  "list",
  "bash",
  "task",
  "external_directory",
  "todowrite",
  "question",
  "webfetch",
  "websearch",
  "repo_clone",
  "repo_overview",
  "lsp",
  "doom_loop",
  "skill",
] as const
export type PermissionTool = (typeof PERMISSION_TOOLS)[number]

/**
 * Les outils dont la règle est **une action seule** (`Schema.optional(Action)`,
 * `config/permission.ts:26-34`) et non une table cible→action : un motif (`git *`) n'y a pas de sens.
 */
export const PERMISSION_ACTION_ONLY_TOOLS = ["todowrite", "question", "webfetch", "websearch", "doom_loop"] as const

/** `PermissionRuleConfig` (`types.gen.ts:1031`) : une action, ou une table cible→action. */
export type PermissionRule = PermissionAction | Record<string, PermissionAction>
/** Les règles telles que le serveur les rend : clé = outil, ou `*` pour « tous ». */
export type PermissionRules = Record<string, PermissionRule>

export interface PermissionReadOptions {
  /** Le dossier visé, comme `?directory=` ailleurs (`session.ts:352-360`). Omis : le défaut du serveur. */
  directory?: string
  signal?: AbortSignal
}

export interface PermissionWriteOptions extends PermissionReadOptions {}

export type PermissionWrite =
  | { ok: true; tool: PermissionTool; action: PermissionAction; rules: PermissionRules }
  | {
      ok: false
      tool: string
      action: string
      reason: "invalid-tool" | "invalid-action" | "write-failed" | "not-persisted"
      message: string
      status?: number
    }

export function isPermissionAction(value: unknown): value is PermissionAction {
  return typeof value === "string" && (PERMISSION_ACTIONS as readonly string[]).includes(value)
}

export function isPermissionTool(value: unknown): value is PermissionTool {
  return typeof value === "string" && (PERMISSION_TOOLS as readonly string[]).includes(value)
}

function ruleOf(value: unknown): PermissionRule | undefined {
  if (isPermissionAction(value)) return value
  if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined
  const table: Record<string, PermissionAction> = {}
  for (const [target, action] of Object.entries(value as Record<string, unknown>)) {
    if (!isPermissionAction(action)) return undefined
    table[target] = action
  }
  return table
}

/**
 * La forme réellement lue. Le schéma accepte le raccourci `permission: "allow"`, que le serveur
 * normalise en `{ "*": "allow" }` (`config/permission.ts:45-46`) : on applique la même
 * normalisation, sinon une valeur héritée d'un `*` passerait pour absente.
 */
export function parsePermissionRules(value: unknown): PermissionRules {
  if (isPermissionAction(value)) return { "*": value }
  if (typeof value !== "object" || value === null || Array.isArray(value)) return {}
  const rules: PermissionRules = {}
  for (const [tool, raw] of Object.entries(value as Record<string, unknown>)) {
    const rule = ruleOf(raw)
    if (rule !== undefined) rules[tool] = rule
  }
  return rules
}

/** La règle à écrire, sans toucher aux autres — l'état attendu après un `PATCH` réussi. */
export function mergePermissionRules(rules: PermissionRules, tool: string, action: PermissionAction): PermissionRules {
  return { ...rules, [tool]: action }
}

/**
 * Une règle ramenée à ce qu'elle dit : l'action qui s'applique à toute cible non nommée — le joker
 * `*` — et les motifs nommés.
 *
 * Les deux formes sont mesurées sur le même serveur : `GET /config` rend `bash: "ask"` pour un outil
 * écrit depuis cette feuille, et `bash: { "*": "allow", "git push*": "ask", … }` quand la règle vient
 * d'un fichier. Le schéma normalise le raccourci en `{ "*": action }` (`config/permission.ts:45-46`) ;
 * comparer les formes brutes ferait donc échouer une écriture pourtant gardée, et laisserait une
 * ligne de la feuille sans valeur alors qu'elle en a une.
 */
export interface NormalizedRule {
  /** L'action des cibles non nommées. Absente quand la table n'a pas de `*`. */
  star?: PermissionAction
  /** Les motifs nommés, `*` exclu : leur ordre de fichier n'entre pas dans la comparaison. */
  patterns: Record<string, PermissionAction>
}

export function normalizeRule(rule: PermissionRule | undefined): NormalizedRule {
  if (typeof rule === "string") return { star: rule, patterns: {} }
  if (rule === undefined) return { patterns: {} }
  const patterns: Record<string, PermissionAction> = {}
  let star: PermissionAction | undefined
  for (const [target, action] of Object.entries(rule)) {
    if (target === "*") star = action
    else patterns[target] = action
  }
  return star === undefined ? { patterns } : { star, patterns }
}

/** Deux règles disent la même chose quand leur joker et leurs motifs coïncident. */
function sameRule(a: PermissionRule | undefined, b: PermissionRule | undefined): boolean {
  const left = normalizeRule(a)
  const right = normalizeRule(b)
  if (left.star !== right.star) return false
  const targets = Object.keys(left.patterns)
  if (targets.length !== Object.keys(right.patterns).length) return false
  return targets.every((target) => left.patterns[target] === right.patterns[target])
}

/** `?directory=` en query : c'est le mécanisme du dépôt pour viser un dossier (`session.ts:352-360`). */
function configPath(directory?: string): string {
  return directory ? `/config?directory=${encodeURIComponent(directory)}` : "/config"
}

/** Les règles en vigueur (`GET /config` → `permission`). Lève si la lecture échoue. */
export async function readPermission(options: PermissionReadOptions = {}): Promise<PermissionRules> {
  const raw = (await getJSON<{ permission?: unknown } | null>(configPath(options.directory), options.signal)) ?? {}
  return parsePermissionRules(raw.permission)
}

/**
 * Écrire une action pour un outil, puis **relire** pour prouver que le serveur l'a gardée.
 *
 * Aucune requête n'est envoyée si l'outil ou l'action ne sont pas dans le schéma : une valeur
 * invalide n'écrit rien. Un abandon (`signal`) est relancé tel quel, comme dans `client.ts:70-73` —
 * ce n'est pas un échec d'écriture à afficher, c'est un appel annulé.
 */
export async function writePermission(
  tool: string,
  action: string,
  options: PermissionWriteOptions = {},
): Promise<PermissionWrite> {
  if (!isPermissionTool(tool)) {
    return {
      ok: false,
      tool,
      action,
      reason: "invalid-tool",
      message: `${tool} is not a permission key declared by the config schema`,
    }
  }
  if (!isPermissionAction(action)) {
    return {
      ok: false,
      tool,
      action,
      reason: "invalid-action",
      message: `${action} is not one of ${PERMISSION_ACTIONS.join("/")}`,
    }
  }
  try {
    const before = await readPermission(options)
    const expected = mergePermissionRules(before, tool, action)
    /**
     * Le joker `*` est **réécrit avec l'outil** quand il existe.
     *
     * Le serveur fusionne en profondeur (`config.ts:991-997`), mais une base qui n'est pas un objet
     * n'est pas fusionnée : elle est remplacée. Or une configuration qui porte le raccourci
     * `permission: "allow"` est lue comme `{"*": "allow"}` (`config/permission.ts:45-46`), et
     * `{ permission: { bash: "deny" } }` écraserait alors la règle de **tous** les autres outils.
     * Envoyer la valeur courante du joker avec la clé modifiée garde la forme que la fusion sait
     * préserver ; la relecture ci-dessous refuse le cas où elle ne l'aurait pas gardée.
     */
    const permission: PermissionRules = {}
    const global = before["*"]
    if (typeof global === "string") permission["*"] = global
    permission[tool] = action
    await patchJSON(configPath(options.directory), { permission }, options.signal)
    const after = await readPermission(options)
    /**
     * La clé écrite se juge sur son **action effective**, pas sur sa forme : le serveur peut rendre
     * `{ "*": action }` — ou la table de motifs d'un fichier dont le `*` porte la même action — là où
     * on a envoyé le raccourci scalaire. Une table **sans** `*` n'a pas d'action : elle reste un échec.
     * Les autres clés, elles, se comparent motif par motif : c'est ce qui démasque un serveur qui
     * remplace `permission` au lieu de le fusionner.
     */
    const lost = Object.keys(expected).filter((key) =>
      key === tool ? normalizeRule(after[key]).star !== action : !sameRule(expected[key], after[key]),
    )
    if (lost.length > 0) {
      return {
        ok: false,
        tool,
        action,
        reason: "not-persisted",
        message: `writing permission.${tool} did not keep ${lost.join(", ")} — the read-back differs from the expected rules`,
      }
    }
    return { ok: true, tool, action, rules: after }
  } catch (error) {
    if (options.signal?.aborted) throw error
    return {
      ok: false,
      tool,
      action,
      reason: "write-failed",
      message: error instanceof Error ? error.message : String(error),
      status: error instanceof TransportError ? error.status : undefined,
    }
  }
}
