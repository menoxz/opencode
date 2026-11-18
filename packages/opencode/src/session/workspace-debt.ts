/**
 * The working tree is the ground truth a shell command cannot fake.
 *
 * `classifyCommand` reads intent; this module reads the result. A closure gate
 * that only reads intent is defeated by a script that writes without naming a
 * target, which is why the debt is computed from both and the observation wins
 * when they disagree.
 */
import { statSync } from "node:fs"

export type StatusEntry = { code: string; filepath: string }

/** `git status --porcelain=v1 -uall` → the files git reports as modified. */
export function parseStatus(output: string): StatusEntry[] {
  const entries: StatusEntry[] = []
  for (const line of output.split("\n")) {
    if (line.length < 4) continue
    const code = line.slice(0, 2).trim()
    const rest = line.slice(3).trim()
    if (!rest) continue
    // Renames carry `old -> new`: the file that exists is the destination.
    const filepath = rest.includes(" -> ") ? rest.split(" -> ").pop()!.trim() : rest
    entries.push({ code: code || "M", filepath: filepath.replace(/^"|"$/g, "") })
  }
  return entries
}

/** Files modified at or after `since` (ms). `since = 0` keeps everything. */
export function modifiedSince(entries: readonly StatusEntry[], since: number): StatusEntry[] {
  if (since <= 0) return [...entries]
  return entries.filter((entry) => {
    try {
      return statSync(entry.filepath).mtimeMs >= since
    } catch {
      // A deleted file has no mtime: it was removed by this session or before it,
      // and a deletion cannot be proven to be ours, so it is not charged as debt.
      return false
    }
  })
}

/**
 * Whether a token is a path a tool could have written.
 *
 * A shell command's arguments are mostly not paths: `Select-Object -Last 316` yielded `316`,
 * `python x.py bpmn_validation_status=valid` yielded `bpmn_validation_status=valid`, and both were
 * charged as files no proof could name — an unsatisfiable refusal. A value is a path when it is not
 * a flag, not an assignment and not a bare count, and when it shows a separator or an extension.
 */
export function looksLikePath(value: string): boolean {
  const path = value.trim()
  if (!path || path.startsWith("-")) return false
  // `key=value` is an argument and a bare number is a count; neither names a file.
  if (path.includes("=") || /^\d+$/.test(path)) return false
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(path)) return false
  // Un jeton qui porte encore de la syntaxe shell ne nomme pas un fichier : `"$env:TEMP\sortie.log"`
  // désigne une variable, et aucune preuve ne peut le nommer — c'était une dette insatisfaisable
  // (mesuré le 2026-11-18 : le contrat exigeait une preuve pour ce jeton, trois tentatives refusées).
  if (/[$`"'%]/.test(path)) return false
  // Une liste (`Remove-Item a.ts,b.ts,c.ts`) est plusieurs arguments, pas un fichier.
  if (path.includes(",")) return false
  // Un `~` non étendu n'est pas un chemin absolu résolu.
  if (path.startsWith("~")) return false
  // Un dossier n'est pas un fichier écrit.
  if (/[/\\]$/.test(path)) return false
  if (/[/\\]/.test(path)) return true
  return /\.[a-z0-9]{1,8}$/i.test(path)
}

/**
 * Splits the observation into the debt this session owes and the changes it does not.
 *
 * `git status` says a file changed, never who changed it: a harness supervisor writing its own
 * `state-*.json`, an editor formatting on save, a second agent in the same tree all appear there.
 * A **tracked** file that changed is an edit to the repository and stays debt whoever wrote it —
 * that is the case the gate exists for. An **untracked** file is charged only when the session said
 * it wrote there (its path, or a directory it named): a new file nobody claimed is reported as
 * unattributed instead of blocking a closure no proof could satisfy.
 */
export function attributeDebt(
  declared: readonly string[],
  observed: readonly StatusEntry[],
): { charged: StatusEntry[]; unattributed: StatusEntry[] } {
  // Coverage is a prefix test against a real observed path, so a fragment cannot cover anything:
  // `316` is no prefix of `out/report.md`. A directory declared without a separator (`mkdir out`)
  // still covers its files, which a `looksLikePath` filter here would have thrown away.
  const flat = declared.map((path) => path.replace(/\\/g, "/").toLowerCase().replace(/\/+$/, "")).filter(Boolean)
  const covered = (filepath: string) => {
    const path = filepath.replace(/\\/g, "/").toLowerCase()
    return flat.some((entry) => path === entry || path.startsWith(`${entry}/`))
  }
  const charged: StatusEntry[] = []
  const unattributed: StatusEntry[] = []
  for (const entry of observed) {
    if (entry.code !== "??" || covered(entry.filepath)) charged.push(entry)
    else unattributed.push(entry)
  }
  return { charged, unattributed }
}

/** The files git sees as modified in `root` right now. Empty when git is absent. */
export function observeWorkspace(root: string, run: (command: string[], cwd: string) => string): StatusEntry[] {
  try {
    return parseStatus(run(["git", "status", "--porcelain=v1", "--untracked-files=all"], root))
  } catch {
    return []
  }
}
