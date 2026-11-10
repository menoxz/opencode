/**
 * Measures how often a real shell command falls in each bucket, to decide
 * whether a model (JEV) earns its place or a parser is enough.
 */
import { DatabaseSync } from "node:sqlite"
import { classifyCommand } from "../src/tool/shell-writes"

const db = new DatabaseSync(process.argv[2]!, { readOnly: true })
const limit = Number(process.argv[3] ?? 4000)
const rows = db
  .prepare(
    "select data from part where data like '%\"tool\":\"bash\"%' and data like '%\"command\"%' order by time_created desc limit ?",
  )
  .all(limit)

const buckets = { readonly: 0, writes: 0, unknown: 0, unparsed: 0 }
const unknownVerbs = new Map<string, number>()
const samples: Array<[string, string]> = []

for (const row of rows) {
  let data: any
  try {
    data = JSON.parse(String((row as any).data))
  } catch {
    buckets.unparsed += 1
    continue
  }
  const command = data?.state?.input?.command
  if (typeof command !== "string" || !command.trim()) {
    buckets.unparsed += 1
    continue
  }
  const verdict = classifyCommand(command)
  if (verdict.kind === "read-only") buckets.readonly += 1
  else if (verdict.kind === "writes") buckets.writes += 1
  else {
    buckets.unknown += 1
    for (const verb of verdict.reason.split(", ")) unknownVerbs.set(verb, (unknownVerbs.get(verb) ?? 0) + 1)
    if (samples.length < 12) samples.push([verdict.reason, command.slice(0, 140).replace(/\s+/g, " ")])
  }
}

const total = buckets.readonly + buckets.writes + buckets.unknown
const share = (n: number) => (total === 0 ? "0.0" : ((n / total) * 100).toFixed(1))
console.log(`sample=${total} unparsed=${buckets.unparsed}`)
console.log(`read-only=${buckets.readonly} (${share(buckets.readonly)}%)`)
console.log(`writes-named=${buckets.writes} (${share(buckets.writes)}%)`)
console.log(`unknown=${buckets.unknown} (${share(buckets.unknown)}%)`)
console.log("--- top unknown reasons")
for (const [verb, count] of [...unknownVerbs].sort((a, b) => b[1] - a[1]).slice(0, 12)) console.log(`${count}\t${verb}`)
console.log("--- unknown samples")
for (const [reason, command] of samples) console.log(`[${reason}] ${command}`)
