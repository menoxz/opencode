/**
 * Version « liste » des parts, pour le chargement d'une session dans la TUI.
 *
 * Mesuré le 2026-11-17 sur la session « Portage GO du service foires internationales » : le
 * `GET /session/<id>/message` renvoyait **5,9 Mo / 2 267 parts**, dont 3 752 Ko de parts `tool`
 * (1 781 Ko de `state.metadata`, 1 160 Ko de sorties, 620 Ko d'entrées), 777 Ko de `reasoning` et
 * 739 Ko de `text`. La TUI parse et rend tout cela à chaque ouverture : c'est le « quelques
 * secondes » avant que la session s'affiche. Cette projection garde tout ce qui est affichable
 * (titre, statut, entrée courte, sortie courte, texte assistant) et retire le poids invisible
 * (métadonnées de snapshot, diffs complets, fichiers entiers injectés dans les entrées d'outil).
 *
 * La donnée complète reste sur le serveur : le même endpoint sans `lean=1` rend l'original.
 */

const TEXT_BUDGET = 32_000
const REASONING_BUDGET = 2_000
const TOOL_OUTPUT_BUDGET = 8_000
const TOOL_INPUT_STRING_BUDGET = 2_000
const PATCH_BUDGET = 4_000
const DIAGNOSTICS_MAX = 50
const DIAGNOSTIC_STRING_BUDGET = 500
const FILES_MAX = 100
const TODOS_MAX = 200
const ANSWERS_MAX = 100
const ANSWER_STRING_BUDGET = 2_000

function clip(text: string | undefined, budget: number): string | undefined {
  if (text === undefined || text.length <= budget) return text
  const cut = text.lastIndexOf("\n", budget)
  const kept = cut > 0 ? text.slice(0, cut) : text.slice(0, budget)
  return `${kept}\n… [tronqué pour l'affichage : ${text.length - kept.length} caractères]`
}

function clipStrings(value: unknown, budget: number, depth = 0): unknown {
  if (typeof value === "string") return clip(value, budget)
  if (depth >= 3 || value === null || typeof value !== "object") return value
  if (Array.isArray(value)) return value.map((item) => clipStrings(item, budget, depth + 1))
  const out: Record<string, unknown> = {}
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    out[key] = clipStrings(item, budget, depth + 1)
  }
  return out
}

/**
 * Métadonnées que la TUI **lit pour rendre** l'outil : sortie bash, diagnostics, diff, compteurs,
 * identifiants, todos, réponses. Les jeter faisait retomber le bloc bash sur la commande brute
 * (mesuré le 2026-12-02 : session rouverte, aucun rendu d'outil) ; elles sont donc conservées,
 * bornées, et seules les métadonnées invisibles (snapshots, gros fichiers) disparaissent.
 */
function leanMetadata(source: unknown): Record<string, unknown> {
  if (!source || typeof source !== "object") return {}
  const input = source as Record<string, unknown>
  const out: Record<string, unknown> = {}
  if (typeof input.output === "string") out.output = clip(input.output, TOOL_OUTPUT_BUDGET)
  if (typeof input.diff === "string") out.diff = clip(input.diff, PATCH_BUDGET)
  for (const key of ["count", "loaded", "matches", "sessionId", "background"] as const) {
    if (input[key] !== undefined) out[key] = input[key]
  }
  if (Array.isArray(input.diagnostics)) {
    out.diagnostics = input.diagnostics
      .slice(0, DIAGNOSTICS_MAX)
      .map((entry) => clipStrings(entry, DIAGNOSTIC_STRING_BUDGET))
  }
  if (Array.isArray(input.files)) {
    out.files = input.files.slice(0, FILES_MAX).map((entry) => {
      if (!entry || typeof entry !== "object") return entry
      const file = { ...(entry as Record<string, unknown>) }
      if (typeof file.patch === "string") file.patch = clip(file.patch, PATCH_BUDGET)
      return file
    })
  }
  if (Array.isArray(input.todos)) out.todos = input.todos.slice(0, TODOS_MAX)
  if (Array.isArray(input.answers)) {
    out.answers = input.answers
      .slice(0, ANSWERS_MAX)
      .map((answer) => (typeof answer === "string" ? clip(answer, ANSWER_STRING_BUDGET) : answer))
  }
  return out
}

/** Projette une part vers sa version affichable (métadonnées retirées, gros textes coupés). */
export function leanPart<T extends { type: string }>(part: T): T {
  const source = part as unknown as Record<string, unknown>
  if (source.type === "text") {
    return { ...source, text: clip(source.text as string, TEXT_BUDGET) } as unknown as T
  }
  if (source.type === "reasoning") {
    return { ...source, text: clip(source.text as string, REASONING_BUDGET) } as unknown as T
  }
  if (source.type === "patch") {
    const files = Array.isArray(source.files) ? source.files : undefined
    if (!files) return part
    return {
      ...source,
      files: files.map((file) => {
        if (!file || typeof file !== "object") return file
        const entry = file as Record<string, unknown>
        return { ...entry, patch: clip(entry.patch as string, PATCH_BUDGET) }
      }),
    } as unknown as T
  }
  if (source.type === "tool") {
    const state = source.state as Record<string, unknown> | undefined
    if (!state) return part
    // `metadata` reste un objet (le schéma de réponse l'exige pour un état complété) mais seule la
    // part que la TUI rend est conservée : sans `output`, le bloc bash retombait sur la commande
    // brute ; sans `diagnostics`/`diff`, write et edit perdaient leur rendu.
    const { output, input, ...rest } = state
    return {
      ...source,
      state: {
        ...rest,
        metadata: leanMetadata(state.metadata),
        output: clip(output as string, TOOL_OUTPUT_BUDGET),
        input: clipStrings(input, TOOL_INPUT_STRING_BUDGET),
      },
    } as unknown as T
  }
  return part
}

export function leanParts<T extends { type: string }>(parts: T[]): T[] {
  return parts.map(leanPart)
}
