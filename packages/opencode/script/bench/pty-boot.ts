/**
 * Banc TUI : temps jusqu'à la première peinture, latence de frappe, octets au repos.
 *
 *   bun run script/bench/pty-boot.ts --exe <chemin> [--arg --standalone] [--wait 30]
 *
 * Lance le binaire dans un PTY (bun-pty) avec un état isolé (XDG_* + HOME sous le dossier temporaire),
 * seul moyen de mesurer un écran que rien ne capture (docs/HARNESS.md).
 */
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import * as path from "node:path"
import { spawn } from "bun-pty"

const argv = process.argv.slice(2)
function flag(name: string, fallback?: string): string | undefined {
  const index = argv.indexOf("--" + name)
  return index >= 0 && argv[index + 1] !== undefined ? argv[index + 1] : fallback
}
function multi(name: string): string[] {
  const out: string[] = []
  for (let index = 0; index < argv.length; index++) {
    if (argv[index] === "--" + name && argv[index + 1] !== undefined) out.push(argv[++index])
  }
  return out
}

const exe = flag("exe")
if (!exe) {
  console.error("usage: bun run script/bench/pty-boot.ts --exe <binaire> [--arg <option>]...")
  process.exit(1)
}
const waitSeconds = Number(flag("wait") ?? 30)
const root = mkdtempSync(path.join(tmpdir(), "opencode-bench-"))
const env: Record<string, string> = {}
for (const [key, value] of Object.entries(process.env)) if (value !== undefined) env[key] = value
Object.assign(env, {
  TERM: "xterm-256color",
  COLORTERM: "truecolor",
  XDG_CONFIG_HOME: path.join(root, "cfg"),
  XDG_DATA_HOME: path.join(root, "data"),
  XDG_STATE_HOME: path.join(root, "state"),
  XDG_CACHE_HOME: path.join(root, "cache"),
  OPENCODE_TEST_HOME: path.join(root, "home"),
  HOME: path.join(root, "home"),
})

const started = performance.now()
const chunks: { t: number; n: number; frames: number }[] = []
let raw = ""
const pty = spawn(exe, multi("arg"), { name: "xterm-256color", cols: 120, rows: 40, cwd: root, env })
pty.onData((data: string) => {
  let frames = 0
  let index = -1
  while ((index = data.indexOf("\x1b[?2026h", index + 1)) >= 0) frames++
  raw += data
  chunks.push({ t: performance.now() - started, n: data.length, frames })
})

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

async function main() {
  const deadline = performance.now() + waitSeconds * 1000
  while (performance.now() < deadline) {
    if (chunks.reduce((sum, chunk) => sum + chunk.n, 0) > 1500) break
    await sleep(50)
  }
  let firstPaint = -1
  let accumulated = 0
  for (const chunk of chunks) {
    accumulated += chunk.n
    if (accumulated > 1500) {
      firstPaint = chunk.t
      break
    }
  }
  await sleep(3500)

  const latencies: number[] = []
  for (const char of "abcdef") {
    const before = chunks.length
    const written = performance.now()
    pty.write(char)
    let observed = -1
    for (let attempt = 0; attempt < 40; attempt++) {
      await sleep(25)
      const after = chunks.slice(before)
      if (after.length > 0) {
        observed = after[after.length - 1].t + started - written
        break
      }
    }
    latencies.push(observed < 0 ? 1000 : observed)
    await sleep(200)
  }

  await sleep(4000)
  console.log(
    JSON.stringify(
      {
        exe,
        args: multi("arg"),
        isolated: root,
        firstPaintMs: Math.round(firstPaint),
        firstBytesMs: Math.round(chunks[0]?.t ?? -1),
        totalKB: Math.round(raw.length / 102.4) / 10,
        frames: chunks.reduce((sum, chunk) => sum + chunk.frames, 0),
        typeMedianMs: Math.round([...latencies].sort((a, b) => a - b)[Math.floor(latencies.length / 2)]),
        typeLatencyMs: latencies.map((value) => Math.round(value)),
      },
      null,
      2,
    ),
  )
  try {
    pty.kill()
  } catch {}
  setTimeout(() => process.exit(0), 200)
}

void main()
