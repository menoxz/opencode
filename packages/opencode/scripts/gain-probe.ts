/**
 * Gain probe: does the check we rely on actually fail when the code is wrong?
 *
 * The rule this implements: a check that stays green on a mutated line has zero
 * gain on that line, whatever its name says. One token on one line is inverted,
 * the command is run, and the file is restored in every exit path — including
 * when the command dies.
 *
 * Usage: bun run packages/opencode/scripts/gain-probe.ts <file> <line> -- <command...>
 * Exit: 0 when the check went red (the probe is discriminating), 1 when it stayed
 * green (the check is decorous), 2 on a usage or file error.
 */
import { readFileSync, writeFileSync } from "node:fs"

const argv = process.argv.slice(2)
// A `--` separator is optional: some launchers consume it before the argument
// list reaches the script, so the first two arguments are positional either way.
const separator = argv.indexOf("--")
const head = separator >= 0 ? argv.slice(0, separator) : argv.slice(0, 2)
const command = separator >= 0 ? argv.slice(separator + 1) : argv.slice(2)

const file = head[0]
const lineNumber = Number(head[1])
if (!file || !Number.isInteger(lineNumber) || command.length === 0) {
  console.error("usage: gain-probe.ts <file> <line> [--] <command...>")
  process.exit(2)
}

const original = readFileSync(file, "utf8")
const lines = original.split("\n")
const index = lineNumber - 1
if (index < 0 || index >= lines.length) {
  console.error(`line ${lineNumber} is outside ${file} (${lines.length} lines)`)
  process.exit(2)
}

/** One token, inverted. Returns undefined when the line carries nothing to invert. */
function swap(line: string): string | undefined {
  const replacement = (token: string): string | undefined => {
    if (token === "==") return "!=="
    if (token === "!=") return "==="
    if (token === "===") return "!=="
    if (token === "!==") return "==="
    if (token === "<") return ">="
    if (token === ">") return "<="
    if (token === "<=") return ">"
    if (token === ">=") return "<"
    if (token === "true") return "false"
    if (token === "false") return "true"
    if (token === "&&") return "||"
    if (token === "||") return "&&"
    return undefined
  }

  const tokens = line.match(/==|!==|===|!=|<=|>=|&&|\|\||\btrue\b|\bfalse\b|[<>]/g)
  for (const token of tokens ?? []) {
    const next = replacement(token)
    if (!next) continue
    const at = line.indexOf(token)
    if (at < 0) continue
    return line.slice(0, at) + next + line.slice(at + token.length)
  }
  return undefined
}

const mutated = swap(lines[index])
if (!mutated || mutated === lines[index]) {
  console.error(`nothing to invert on line ${lineNumber}: ${lines[index]}`)
  process.exit(2)
}

console.log(`mutating ${file}:${lineNumber}\n- ${lines[index]}\n+ ${mutated}`)
let status = 1
const started = Date.now()
try {
  writeFileSync(file, [...lines.slice(0, index), mutated, ...lines.slice(index + 1)].join("\n"))
  const result = Bun.spawnSync(command, { stdout: "inherit", stderr: "inherit" })
  status = result.exitCode ?? 1
} finally {
  writeFileSync(file, original)
}

const elapsed = Date.now() - started
if (status !== 0) {
  console.log(`GAIN: the check went red on the mutation (exit ${status}, ${elapsed} ms) — it discriminates.`)
  process.exit(0)
}
console.log(`NO GAIN: the check stayed green on the mutation (${elapsed} ms) — it proves nothing about this line.`)
process.exit(1)
