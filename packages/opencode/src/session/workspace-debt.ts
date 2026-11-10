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

/** The files git sees as modified in `root` right now. Empty when git is absent. */
export function observeWorkspace(root: string, run: (command: string[], cwd: string) => string): StatusEntry[] {
  try {
    return parseStatus(run(["git", "status", "--porcelain=v1", "--untracked-files=all"], root))
  } catch {
    return []
  }
}
