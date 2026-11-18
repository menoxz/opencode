import { looksLikePath } from "@/session/workspace-debt"

/**
 * Reading a shell command for what it *writes*, so the evidence gate can hold a
 * session to the files it touched through `bash` and not only through `edit`.
 *
 * The shell is Turing-complete (`eval`, `sh -c`, `node -e`, here-docs into an
 * interpreter), so no parser can decide "this command wrote nothing". The design
 * is therefore inverted, and fail-open only where a detector exists behind it:
 *
 * - a command is `read-only` only when every simple command of it is a verb from
 *   a closed list AND it carries no redirection and no substitution;
 * - it is `writes` when a write verb or a redirection names targets;
 * - everything else is `unknown` — which is not a debt by itself, because the
 *   closure gate also observes the working tree (`git status`), and that
 *   observation is the ground truth this module cannot be.
 *
 * A verb table is a bet on the command set; the disk is not. That is why
 * `unknown` costs nothing here and a `writes` verdict is what raises the debt.
 */

/** Commands that cannot write, as long as they name no target we missed. */
const READ_ONLY = new Set([
  "cat",
  "cd",
  "date",
  "dir",
  "echo",
  "false",
  "findstr",
  "gh",
  "git",
  "grep",
  "head",
  "jq",
  "ls",
  "node",
  "pwd",
  "rg",
  "select-string",
  "sort",
  "stat",
  "tail",
  "test",
  "true",
  "type",
  "where",
  "which",
  "wc",
  // PowerShell, which is the shell of this environment: the previous table read
  // every `Select-Object` as a potential writer, which is how a measurement of
  // the real command set turned into a measurement of the table's ignorance.
  "add-type",
  "compare-object",
  "convertfrom-json",
  "convertto-json",
  "foreach-object",
  "format-list",
  "format-table",
  "get-childitem",
  "get-ciminstance",
  "get-command",
  "get-content",
  "get-help",
  "get-item",
  "get-itemproperty",
  "get-location",
  "get-process",
  "group-object",
  "measure-object",
  "out-string",
  "resolve-path",
  "select-object",
  "set-location",
  "sort-object",
  "split-path",
  "start-sleep",
  "test-path",
  "where-object",
  "write-host",
  "write-output",
])

/** The value that follows a named parameter, if it is there. */
function named(args: readonly string[], names: readonly string[]): string[] {
  const found: string[] = []
  for (let index = 0; index < args.length; index++) {
    const word = args[index]!.toLowerCase()
    for (const name of names) {
      if (word === name) {
        const value = args[index + 1]
        if (value) found.push(value)
      } else if (word.startsWith(`${name}:`)) {
        found.push(args[index]!.slice(name.length + 1))
      } else if (word.startsWith(`${name}=`)) {
        found.push(args[index]!.slice(name.length + 1))
      }
    }
  }
  return found
}

const PS_PATH = ["-literalpath", "-path", "-destination", "-outfile", "-filepath"]

/** `git status|log|diff|…` reads; `git add|commit|checkout` does not. */
const GIT_READ_ONLY = new Set([
  "status",
  "log",
  "diff",
  "show",
  "rev-parse",
  "describe",
  "merge-base",
  "ls-files",
  "blame",
  "branch",
  "tag",
  "remote",
  "config",
  "worktree",
  "grep",
  "cat-file",
  "for-each-ref",
])

/** A verb whose arguments name the files they write. */
const WRITE_VERBS: Record<string, (args: readonly string[]) => string[]> = {
  tee: (args) => args.filter((arg) => !arg.startsWith("-")),
  cp: (args) => last(args, 1),
  mv: (args) => last(args, 1),
  rm: (args) => args.filter((arg) => !arg.startsWith("-")),
  touch: (args) => args.filter((arg) => !arg.startsWith("-")),
  mkdir: (args) => args.filter((arg) => !arg.startsWith("-")),
  sed: (args) => (args.some((arg) => arg === "-i" || arg.startsWith("-i")) ? last(args, 1) : []),
  truncate: (args) => last(args, 1),
  dd: (args) => args.filter((arg) => arg.startsWith("of=")).map((arg) => arg.slice(3)),
  // PowerShell writers: `Set-Content -LiteralPath x`, `Out-File -Path x`, …
  "set-content": (args) => [...named(args, PS_PATH)],
  "add-content": (args) => [...named(args, PS_PATH)],
  "out-file": (args) => [...named(args, PS_PATH)],
  "set-item": (args) => [...named(args, PS_PATH)],
  "new-item": (args) => [...named(args, PS_PATH), ...last(args, 1)],
  "remove-item": (args) => [...named(args, PS_PATH), ...last(args, 1)],
  "copy-item": (args) => [...named(args, PS_PATH), ...last(args, 1)],
  "move-item": (args) => [...named(args, PS_PATH), ...last(args, 1)],
  "rename-item": (args) => [...named(args, PS_PATH), ...last(args, 1)],
}

function last(args: readonly string[], count: number): string[] {
  const positionals = args.filter((arg) => !arg.startsWith("-"))
  return positionals.slice(Math.max(0, positionals.length - count))
}

const REDIRECT = /(?:^|[^0-9&])(?:1|2)?>>?\|?\s*("[^"]+"|'[^']+'|[^\s;&|<>]+)/g

/** A line that is not a command: an assignment, a counter, a block keyword. */
const STATEMENT = /^(?:[$@][\w.:]+(?:\+\+|--)?\s*(?:=|\+=|-=|\+\+|--)?|if\b|else\b|elseif\b|foreach\b|while\b|for\b|try\b|catch\b|finally\b|function\b|param\b|\{|\}|#)/i

export type ShellVerdict =
  | { kind: "read-only" }
  | { kind: "writes"; targets: string[] }
  | { kind: "unknown"; reason: string }

/** Split into simple commands, keeping quoted spans intact. */
function segments(command: string): string[] {
  const out: string[] = []
  let current = ""
  let quote = ""
  const push = () => {
    if (current.trim()) out.push(current.trim())
    current = ""
  }
  for (let index = 0; index < command.length; index++) {
    const char = command[index]!
    if (quote) {
      current += char
      if (char === quote) quote = ""
      continue
    }
    if (char === '"' || char === "'") {
      quote = char
      current += char
      continue
    }
    if (char === ";" || char === "\n") {
      push()
      continue
    }
    // `2>&1` and `&>` are redirections, not separators: splitting on every `&`
    // turned `2>&1` into a phantom segment named `1`, and a phantom segment is
    // an unknown verb, which is an unknown command, which is a false debt.
    if (char === "&") {
      const previous = command[index - 1] ?? ""
      const next = command[index + 1] ?? ""
      if (next === ">") {
        current += char
        continue
      }
      if (previous === ">") {
        current += char
        continue
      }
      push()
      continue
    }
    if (char === "|") {
      // A pipe cannot write, but it also ends the command: `a | b` is two verbs.
      if ((command[index - 1] ?? "") === "|") continue
      push()
      continue
    }
    current += char
  }
  if (current.trim()) out.push(current.trim())
  return out
}

function words(segment: string): string[] {
  return segment
    .replace(/"([^"]*)"|'([^']*)'/g, (_, a, b) => (a ?? b ?? "").replace(/\s+/g, "\u0000"))
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.replace(/\u0000/g, " "))
}

function verbOf(segment: string): { verb: string; args: string[] } {
  const tokens = words(segment)
  let index = 0
  // Skip `VAR=value` prefixes and `sudo`/`time` decorations.
  while (index < tokens.length && (/^[A-Za-z_][A-Za-z0-9_]*=/.test(tokens[index]!) || tokens[index] === "sudo")) index++
  const verb = (tokens[index] ?? "").toLowerCase()
  return { verb, args: tokens.slice(index + 1) }
}

/**
 * Un jeton de cible arrive parfois en liste ou entre guillemets : `Remove-Item a.ts,b.ts,c.ts -Force`
 * donnait **une** cible `a.ts,b.ts,c.ts`, et `*> "$env:TEMP\sortie.log"` une cible qui est une
 * variable. La première était facturée comme un fichier qu'aucune preuve ne peut nommer, la seconde
 * aussi (mesuré le 2026-11-18 : trois clôtures refusées pour ces jetons). On découpe et on retire les
 * guillemets **avant** de juger : une vraie liste est facturée par fichier, une variable ne l'est pas.
 */
export function normalizeTargets(targets: readonly string[]): string[] {
  return targets
    .flatMap((target) =>
      target
        .split(",")
        .map((part) => part.trim().replace(/^["']+|["']+$/g, ""))
        .filter(Boolean),
    )
    .filter((target) => target.length > 0)
}

export function classifyCommand(command: string): ShellVerdict {
  const trimmed = command.trim()
  if (!trimmed) return { kind: "read-only" }

  // A substitution or a here-doc hands the command to whatever it names.
  if (/\$\(|`|<<|>\s*\(/.test(trimmed)) {
    const targets = normalizeTargets(
      [...trimmed.matchAll(REDIRECT)].map((match) => match[1]).filter((it): it is string => !!it),
    ).filter((target) => looksLikePath(target))
    if (targets.length > 0) return { kind: "writes", targets }
    return { kind: "unknown", reason: "contains a substitution or a here-doc" }
  }

  const targets: string[] = []
  for (const match of trimmed.matchAll(REDIRECT)) {
    const target = match[1]
    if (target && !target.startsWith("&")) targets.push(target)
  }

  const unknown: string[] = []
  for (const segment of segments(trimmed)) {
    // A statement is not a command: `$out = ...`, `$i++`, `if (...) {`. Read as
    // verbs they looked like unknown writers, which inflated the "unknown"
    // bucket by half in the measurement of 4 000 real commands.
    if (STATEMENT.test(segment)) continue
    const { verb, args } = verbOf(segment)
    if (!verb) continue
    const writer = WRITE_VERBS[verb]
    if (writer) {
      targets.push(...writer(args))
      continue
    }
    if (verb === "git") {
      const sub = (args[0] ?? "").toLowerCase()
      if (GIT_READ_ONLY.has(sub)) continue
      unknown.push(`git ${sub || "(no sub-command)"}`)
      continue
    }
    if (verb === "node" && (args[0] === "--version" || args[0] === "-v")) continue
    if (verb === "bash" || verb === "sh" || verb === "cmd" || verb === "pwsh" || verb === "powershell") {
      unknown.push(`${verb} with an inline script`)
      continue
    }
    if (verb === "npm" || verb === "bun" || verb === "pnpm" || verb === "yarn" || verb === "make") {
      unknown.push(`${verb} may run a project script`)
      continue
    }
    if (!READ_ONLY.has(verb)) unknown.push(verb)
  }

  // Only tokens that can be a path: a positional argument is often a count
  // (`Select-Object -Last 316`) or an assignment (`key=valid`), and a fragment
  // charged as a file is a proof nobody can write.
  const named = [...new Set(normalizeTargets(targets))].filter(
    (target) => looksLikePath(target) && !target.startsWith("/dev/"),
  )
  if (named.length > 0) return { kind: "writes", targets: named }
  if (unknown.length > 0) return { kind: "unknown", reason: unknown.slice(0, 3).join(", ") }
  return { kind: "read-only" }
}
