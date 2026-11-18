export type GoalFindingStatus = "open" | "closed" | "residual" | "out_of_scope"
export type GoalFindingSeverity = "info" | "low" | "medium" | "high" | "critical"

export interface GoalFinding {
  id: string
  severity: GoalFindingSeverity
  status: GoalFindingStatus
  summary: string
  scope?: string
  evidence: string[]
  firstSeenAt: number
  updatedAt: number
}

function unique(items: readonly string[]) {
  return [...new Set(items.map((item) => item.trim()).filter(Boolean))]
}

/** A proof has to point at something someone else could re-observe. Approval
 *  words are not proof, and this is exactly the failure mode the gate exists to
 *  catch: the model asserting success in the language of success. */
export const VAGUE_PROOF =
  /^(ok|okay|done|fait|termin[ée]s?|c'?est bon|[çc]a marche|works?|working|fine|good|yes|oui|valid[ée]?|success|r[ée]ussi|conforme|v[ée]rifi[ée]s?|test[ée]s?|no issues?|aucun probl[èe]me)[\s.!]*$/i

/** A proof that points at the claim instead of at an artifact: "see above" is
 *  re-observable only by someone who already believes the claim. */
const SELF_REFERENCE =
  /\b(?:see (?:my|the) (?:previous|above|earlier)|as (?:i )?(?:said|above|mentioned)|same as (?:before|above)|voir (?:plus haut|ci-dessus)|comme (?:dit|indiqu|mentionn)[ée]? (?:plus haut|ci-dessus)|cf\.\s*(?:plus haut|ci-dessus)|idem)\b/i

/** A slot filled with the name of a slot: `<chemin>`, `n/a`, `cmd`, `exit`. */
/** A bare path is re-observable: anyone can open it and see the same thing. The contract's own
 *  refusal advertises "file path and content" as a valid proof, but only `path:line` was accepted —
 *  so a proof citing a committed document was rejected while the message said it was fine
 *  (mesuré le 2026-11-18 : un livrable pourtant cité mot pour mot restait « non prouvé », et le
 *  mode `blocked` réclamait alors un blocage externe pour un livrable livré).
 *
 *  Il faut **au moins un dossier** dans le chemin : un simple nom de fichier nu glissé dans une
 *  phrase d'approbation (« b.md was verified and everything is fine ») n'est pas une ancre, c'est une
 *  assertion qui nomme un fichier — le test de dette dérivée l'exige, et il a raison. */
const FILE_PATH =
  /(?:^|[\s("'`])(?:[A-Za-z]:[\\/]|\.{0,2}[\\/])?(?:[\w.@-]+[\\/])+[\w.@-]+\.(?:ts|tsx|mts|cts|js|jsx|mjs|cjs|md|mdx|json|jsonc|sql|ya?ml|toml|txt|sh|ps1|py|rs|go|java|css|html|astro|svelte|vue)\b/

const PLACEHOLDER = /^(?:<[^>]*>|[.…]+|n\/?a|todo|tbd|x{3,}|cmd|command|chemin|path|valeur|value|exit|code)$/i

/** `bun test x.ts` → exit 0 : the command is what makes the code meaningful. */
const COMMAND_EXIT = /\bexit(?:\s*(?:code|=|:))?\s*(-?\d+)\b/i

/** `src/index.ts:42` — a location a second party can reopen. */
const FILE_LINE = /[\w.\\/-]+\.\w{1,10}:\d+/

/** A measured quantity, or a count with its unit: `36 pass`, `12.4 %`, `93 ms`. */
const MEASURED =
  /\b\d+(?:[.,]\d+)?\s*(?:%|ms\b|s\b|sec|kb\b|mb\b|gb\b)|\b\d+\s*(?:tests?|assertions?|pass(?:ed|ing)?|fail(?:ed|ing)?|failures?|warnings?)\b|\b(?:pass|passed|fail|failed)\s*[:=]\s*\d+/i

/** A commit id or a checksum. */
const HASH = /\b[0-9a-f]{40}\b|\b(?:sha\S*|commit|hash)\W{0,8}[0-9a-f]{7,40}\b/i

const URL = /https?:\/\/\S+/i

export type ProofVerdict = { ok: true } | { ok: false; reason: string }

/**
 * Whether a proof points at something a second party could re-observe.
 *
 * The previous predicate accepted anything containing a digit, a slash or the
 * word "test", so `tests pass`, `exit 0` with no command in it, or a bare path
 * closed a DoD item without proving anything: the gate existed and could not
 * fail — measured on this repository, `proofIsSubstantive("tests pass")` was
 * true. This one asks for an *anchor* of finite form and states why it refused,
 * so the refusal teaches the shape of the artifact instead of repeating "add
 * evidence".
 */
export function proofVerdict(proof: string): ProofVerdict {
  const value = proof.trim()
  if (value.length < 12) return { ok: false, reason: "shorter than 12 characters — not an artifact" }
  if (VAGUE_PROOF.test(value)) return { ok: false, reason: "an approval word, not a proof" }
  if (SELF_REFERENCE.test(value)) return { ok: false, reason: "points at earlier words, not at an artifact" }

  const exit = COMMAND_EXIT.exec(value)
  if (exit) {
    const command = value
      .slice(0, exit.index)
      .replace(/[`'"\s]+$/g, "")
      .trim()
    if (command.length >= 2 && !PLACEHOLDER.test(command)) return { ok: true }
  }
  if (FILE_LINE.test(value)) return { ok: true }
  if (FILE_PATH.test(value)) return { ok: true }
  if (MEASURED.test(value)) return { ok: true }
  if (HASH.test(value)) return { ok: true }
  if (URL.test(value)) return { ok: true }
  return {
    ok: false,
    reason:
      "names no re-observable anchor (command + exit code, file:line, measured value with its unit, hash, URL)",
  }
}

/** The contract's DoD gate and the findings closure both ask this one question. */
export function proofIsSubstantive(proof: string): boolean {
  return proofVerdict(proof).ok
}

/** The little a part has to expose for the debt to be derived from it. */
export type TouchedPart = {
  type: string
  tool?: string
  state?: { input?: Record<string, unknown> }
}

const WRITES = new Set(["edit", "write"])
const PATCH_TARGET = /^\*\*\* (?:Update|Add|Delete) File: (.+)$/gm

/**
 * Every file this session claims to have written, derived from the tool calls
 * themselves rather than from the model's account of them: the debt is a fact
 * about the transcript, so it cannot be forgotten, restated away, or rot.
 */
export function touchedFiles(parts: readonly TouchedPart[]): string[] {
  const seen = new Set<string>()
  for (const part of parts) {
    if (part.type !== "tool" || !part.tool) continue
    const input = part.state?.input ?? {}
    if (WRITES.has(part.tool)) {
      const filepath = input.filePath
      if (typeof filepath === "string" && filepath.trim()) seen.add(filepath.trim())
      continue
    }
    if (part.tool !== "apply_patch") continue
    const patch = input.patchText
    if (typeof patch !== "string") continue
    for (const match of patch.matchAll(PATCH_TARGET)) {
      const filepath = match[1]?.trim()
      if (filepath) seen.add(filepath)
    }
  }
  return [...seen]
}

/** A proof names a file when it carries the path, or at least its basename. */
export function namesFile(proof: string, filepath: string): boolean {
  const flat = proof.replace(/\\/g, "/").toLowerCase()
  const base = filepath.replace(/\\/g, "/").split("/").pop()?.toLowerCase() ?? ""
  if (!base) return false
  if (flat.includes(filepath.replace(/\\/g, "/").toLowerCase())) return true
  return base.length >= 3 && flat.includes(base)
}

/**
 * Files a `bash` call named as written but that no `edit`/`write` call recorded:
 * the intent half of the debt, taken from the command classifier. Paths outside
 * the workspace are kept — the observation cannot see them, so nothing else can.
 */
export function shellWrittenFiles(parts: readonly TouchedPart[], classify: (command: string) => string[]): string[] {
  const seen = new Set<string>()
  for (const part of parts) {
    if (part.type !== "tool" || part.tool !== "bash") continue
    const command = part.state?.input?.command
    if (typeof command !== "string") continue
    for (const target of classify(command)) seen.add(target.trim())
  }
  return [...seen]
}

/**
 * The files of this session no valid proof names: the derived half of the debt.
 * Empty means every written file is accounted for by an artifact.
 */
export function unaccountedFiles(
  parts: readonly TouchedPart[],
  evidence: readonly { proof: string }[],
): string[] {
  const proven = evidence.filter((entry) => proofVerdict(entry.proof).ok)
  return touchedFiles(parts).filter((filepath) => !proven.some((entry) => namesFile(entry.proof, filepath)))
}

export function mergeGoalFindings(
  existing: readonly GoalFinding[] = [],
  incoming: readonly GoalFinding[] = [],
  now = Date.now(),
): GoalFinding[] {
  const order: string[] = []
  const merged = new Map<string, GoalFinding>()
  for (const item of existing) {
    const id = item.id.trim().toUpperCase()
    if (!merged.has(id)) order.push(id)
    merged.set(id, { ...item, id, evidence: unique(item.evidence) })
  }
  for (const item of incoming) {
    const id = item.id.trim().toUpperCase()
    if (!id) continue
    const previous = merged.get(id)
    const incomingEvidence = unique(item.evidence)
    if (!previous) {
      order.push(id)
      merged.set(id, {
        ...item,
        id,
        status: item.status !== "open" && !incomingEvidence.some(proofIsSubstantive) ? "open" : item.status,
        evidence: incomingEvidence,
        firstSeenAt: item.firstSeenAt || now,
        updatedAt: now,
      })
      continue
    }
    const evidence = unique([...previous.evidence, ...incomingEvidence])
    let status = previous.status
    if (item.status === previous.status) status = previous.status
    else if (item.status === "closed" && incomingEvidence.length > 0) status = "closed"
    else if (
      (item.status === "residual" || item.status === "out_of_scope") &&
      // Une décision de périmètre n'est pas une preuve de fermeture : elle se satisfait d'une
      // justification écrite, pas d'une ancre ré-observable. Exiger ici une preuve *substantielle*
      // rendait `residual` et `out_of_scope` impossibles à poser : l'outil ignorait le statut **en
      // silence** et le constat restait `open` (mesuré le 2026-11-18, quatre tentatives, statut
      // inchangé, clôture refusée). Le garde-fou contre l'échappatoire reste ailleurs :
      // `blockingResidualFindings` refuse un `residual` high/critical sur un livrable d'implémentation.
      incomingEvidence.length > 0
    )
      status = item.status
    else if (item.status === "open" && incomingEvidence.length > 0) status = "open"
    const changed = status !== previous.status || evidence.length !== previous.evidence.length || item.summary !== previous.summary || item.scope !== previous.scope
    merged.set(id, changed ? {
      ...previous,
      severity: item.severity,
      status,
      summary: item.summary || previous.summary,
      scope: item.scope ?? previous.scope,
      evidence,
      updatedAt: now,
    } : previous)
  }
  return order.map((id) => merged.get(id)!)
}
