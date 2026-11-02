// Live A/B of turn_plan (ON vs OFF) on headless `run` tasks, one arm per run,
// alternating, same binary, same task.
//
// Why this file exists: docs/HARNESS.md records the criterion for judging a
// harness feature, and a criterion without a reproducible artifact drifts. This
// is that artifact for turn_plan. Run it with:
//
//   bun scripts/ab-headless-turn-plan.ts
//   AB_N=8 AB_CAP=26 bun scripts/ab-headless-turn-plan.ts
//
// Pre-registered decision rule (fixed before the first run, in docs/HARNESS.md):
//   beneficial  ⇔ mean tokens lower with delta < −2·SE and success not degraded
//   harmful     ⇔ mean tokens higher with delta > +2·SE, or success down by >1 run
//   otherwise   ⇔ no measurable effect
//
// Isolation that matters: the global config sets `experimental.turn_plan = true`,
// and `TurnPlan.enabled()` ORs the config with the flag — so an env var alone
// would leave the control arm using the very feature it must not use. Each arm
// therefore runs with its own config copy where the key is forced.
//
// Environmental failures ("Upstream model provider is temporarily unavailable")
// are no-verdict runs, not arm failures: they are excluded and replayed, the same
// way src/eval/real-runner.ts treats a transient spawn/provider error. Scoring
// them as failures manufactures a difference out of the provider's availability.

import * as fs from "node:fs"
import * as path from "node:path"
import { Database } from "bun:sqlite"

const ROOT = process.env.AB_ROOT ?? path.join(process.env.TEMP ?? "/tmp", "opencode-ab-turn-plan")
const EXE = process.env.AB_EXE ?? path.resolve(import.meta.dir, "../dist/bin/opencode.exe")
const GLOBAL_CONFIG = process.env.AB_CONFIG ?? path.join(process.env.USERPROFILE ?? process.env.HOME ?? "", ".config/opencodev2/opencode.jsonc")
const MODEL = process.env.AB_MODEL ?? "commandcode/inclusionai/ling-3.1-flash"
const PER_ARM = Number(process.env.AB_N ?? "8")
const CAP = Number(process.env.AB_CAP ?? "26")
const RUN_TIMEOUT_MS = 300_000
const NODE = process.env.AB_NODE ?? "node"

const TASK = [
  "In the current directory, create two files and make the check pass.",
  "1. `math.js` (CommonJS) exporting `add(a, b)` and `mul(a, b)`.",
  "2. `math.test.js` that exercises both functions.",
  "Run the test file with node and make sure it passes. Then stop.",
].join(" ")

// Verified independently of the agent's claim, in each sandbox.
const CHECK_SOURCE = [
  "const m = require('./math.js')",
  "if (typeof m.add !== 'function' || typeof m.mul !== 'function') process.exit(2)",
  "if (m.add(2, 3) !== 5) process.exit(3)",
  "if (m.mul(2, 3) !== 6) process.exit(4)",
  "if (m.add(-1, 1) !== 0) process.exit(5)",
  "process.exit(0)",
].join("\n")

const TRANSIENT =
  /temporarily unavailable|ECONNRESET|ETIMEDOUT|socket hang up|rate.?limit|overloaded|\b(429|502|503)\b/i

type Run = {
  arm: "on" | "off"
  attempt: number
  valid: boolean
  ok: boolean
  steps: number
  turnPlanCalls: number
  tokens: number
  cacheRead: number
  durationMs: number
  error?: string
}

fs.mkdirSync(ROOT, { recursive: true })
const DB_PATH = path.join(ROOT, `ab-${Date.now()}.db`)

// One config per arm, copied from the real one so providers still resolve.
const globalText = fs.readFileSync(GLOBAL_CONFIG, "utf8")
for (const [arm, value] of [["on", "true"], ["off", "false"]] as const) {
  if (!/"turn_plan":\s*(true|false)/.test(globalText))
    throw new Error(`could not find "turn_plan" in ${GLOBAL_CONFIG} — refuse to run a bench whose arms are identical`)
  fs.writeFileSync(
    path.join(ROOT, `config-${arm}.jsonc`),
    globalText.replace(/"turn_plan":\s*(true|false)/, `"turn_plan": ${value}`),
  )
}

async function runOnce(arm: "on" | "off", attempt: number): Promise<Run> {
  const dir = path.join(ROOT, `${arm}-${attempt}`)
  fs.mkdirSync(dir, { recursive: true })
  const started = Date.now()

  const proc = Bun.spawn([EXE, "run", "--headless", "--dangerously-skip-permissions", "--model", MODEL, TASK], {
    cwd: dir,
    // "ignore" is what makes this reliable: a pipe left open by the parent used to
    // hang `run` on `Bun.stdin.text()` before any session existed (fixed in
    // src/cli/cmd/run.ts via shouldReadPipedStdin).
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
    env: {
      ...process.env,
      OPENCODE_DB: DB_PATH,
      OPENCODE_CONFIG: path.join(ROOT, `config-${arm}.jsonc`),
      OPENCODE_EXPERIMENTAL_TURN_PLAN: arm === "on" ? "1" : "0",
    },
  })

  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<"timeout">((resolve) => {
    timer = setTimeout(() => resolve("timeout"), RUN_TIMEOUT_MS)
  })
  const finished = Promise.all([proc.exited, new Response(proc.stdout).text(), new Response(proc.stderr).text()])
  const outcome = await Promise.race([finished, timeout])
  if (timer) clearTimeout(timer)

  if (outcome === "timeout") {
    try {
      proc.kill()
    } catch {}
    return { arm, attempt, valid: false, ok: false, steps: 0, turnPlanCalls: 0, tokens: 0, cacheRead: 0, durationMs: Date.now() - started, error: "timeout" }
  }

  const [exitCode, stdout, stderr] = outcome
  const durationMs = Date.now() - started

  let headless: { type?: string; sessionID?: string; success?: boolean; error?: string | null } | undefined
  for (const line of stdout.split("\n")) {
    const trimmed = line.trim()
    if (!trimmed.startsWith("{")) continue
    try {
      const parsed = JSON.parse(trimmed)
      if (parsed.type === "headless_result") headless = parsed
    } catch {}
  }

  fs.writeFileSync(path.join(dir, "__check.cjs"), CHECK_SOURCE)
  const artifactOk = Bun.spawnSync([NODE, "__check.cjs"], { cwd: dir, stdin: "ignore" }).exitCode === 0

  let steps = 0
  let turnPlanCalls = 0
  let tokens = 0
  let cacheRead = 0
  if (headless?.sessionID) {
    const db = new Database(DB_PATH, { readonly: true })
    try {
      const rows = db
        .query(
          `select json_extract(data,'$.tokens.input') as i,
                  json_extract(data,'$.tokens.output') as o,
                  json_extract(data,'$.tokens.reasoning') as r,
                  json_extract(data,'$.tokens.cache.read') as c
             from message
            where session_id = ? and json_extract(data,'$.role') = 'assistant'`,
        )
        .all(headless.sessionID) as { i: number | null; o: number | null; r: number | null; c: number | null }[]
      steps = rows.length
      for (const row of rows) {
        tokens += (row.i ?? 0) + (row.o ?? 0) + (row.r ?? 0)
        cacheRead += row.c ?? 0
      }
      turnPlanCalls = (
        db
          .query(
            `select count(*) as n from part
              where session_id = ? and json_extract(data,'$.tool') = 'turn_plan'`,
          )
          .get(headless.sessionID) as { n: number }
      ).n
    } finally {
      db.close()
    }
  }

  const error =
    headless?.success === true && artifactOk ? undefined : (headless?.error ?? stderr.slice(-200) ?? `exit ${exitCode}`)
  const valid = !(error && TRANSIENT.test(error))
  const ok = valid && exitCode === 0 && headless?.success === true && artifactOk
  return { arm, attempt, valid, ok, steps, turnPlanCalls, tokens, cacheRead, durationMs, error }
}

const runs: Run[] = []
const log = (line: string) => {
  fs.appendFileSync(path.join(ROOT, "progress.log"), line + "\n")
  process.stdout.write(line + "\n")
}

const validCount = (arm: "on" | "off") => runs.filter((r) => r.arm === arm && r.valid).length

let attempt = 0
while (attempt < CAP) {
  const arm = attempt % 2 === 0 ? "on" : "off"
  if (validCount("on") >= PER_ARM && validCount("off") >= PER_ARM) break
  const result = await runOnce(arm, attempt)
  runs.push(result)
  log(
    `${arm} t${attempt}: valid=${result.valid} ok=${result.ok} steps=${result.steps} plan=${result.turnPlanCalls} tokens=${result.tokens} cache=${result.cacheRead} ${Math.round(result.durationMs / 1000)}s${result.error ? ` err=${result.error.slice(0, 60)}` : ""}`,
  )
  attempt++
}

const stats = (values: number[]) => {
  if (values.length === 0) return { mean: 0, se: Number.POSITIVE_INFINITY, n: 0 }
  const mean = values.reduce((a, b) => a + b, 0) / values.length
  const variance = values.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, values.length - 1)
  return { mean, se: Math.sqrt(variance / values.length), n: values.length }
}

const valid = runs.filter((r) => r.valid)
const lines: string[] = []
lines.push(`runs: ${runs.length} | valid: ${valid.length} (ON ${valid.filter((r) => r.arm === "on").length}, OFF ${valid.filter((r) => r.arm === "off").length})`)
lines.push(`excluded as no-verdict: ${runs.length - valid.length}`)
lines.push("")
for (const metric of ["tokens", "cacheRead", "steps", "turnPlanCalls"] as const) {
  const on = stats(valid.filter((r) => r.arm === "on").map((r) => r[metric]))
  const off = stats(valid.filter((r) => r.arm === "off").map((r) => r[metric]))
  const delta = on.mean - off.mean
  const se = Math.sqrt(on.se ** 2 + off.se ** 2)
  const t = se === 0 || !Number.isFinite(se) ? 0 : delta / se
  lines.push(
    `${metric.padEnd(13)} ON ${on.mean.toFixed(0).padStart(7)} ±${on.se.toFixed(0).padStart(6)} (n=${on.n}) | OFF ${off.mean.toFixed(0).padStart(7)} ±${off.se.toFixed(0).padStart(6)} (n=${off.n}) | delta ${delta.toFixed(0).padStart(7)} t ${t.toFixed(2)}`,
  )
}
lines.push("")
const okOn = valid.filter((r) => r.arm === "on" && r.ok).length
const okOff = valid.filter((r) => r.arm === "off" && r.ok).length
lines.push(`task success on valid runs: ON ${okOn}/${valid.filter((r) => r.arm === "on").length} | OFF ${okOff}/${valid.filter((r) => r.arm === "off").length}`)

console.log("\n" + lines.join("\n"))
fs.writeFileSync(path.join(ROOT, "summary.txt"), lines.join("\n") + "\n")
fs.writeFileSync(path.join(ROOT, "runs.json"), JSON.stringify(runs, null, 2))
