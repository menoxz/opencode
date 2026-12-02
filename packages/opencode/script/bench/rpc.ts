/**
 * Banc RPC : latence des lectures que le TUI paie au démarrage (`/config`, `/session`).
 *
 *   bun run script/bench/rpc.ts --url http://127.0.0.1:4096 [--path /config] [--n 45] [--warm 5]
 *
 * Sortie JSON : p50/p95/min, une ligne par chemin. Même script pour l'officiel et le fork : c'est
 * la condition pour comparer deux binaires (docs/HARNESS.md, « service et chargement »).
 */
const argv = process.argv.slice(2)
function flag(name: string, fallback?: string): string | undefined {
  const index = argv.indexOf("--" + name)
  return index >= 0 && argv[index + 1] !== undefined ? argv[index + 1] : fallback
}

const base = flag("url") ?? "http://127.0.0.1:4096"
const paths = (flag("path") ?? "/config,/session").split(",").filter(Boolean)
const total = Number(flag("n") ?? 45)
const warmup = Number(flag("warm") ?? 5)

async function one(url: string): Promise<number> {
  const started = performance.now()
  const response = await fetch(url)
  await response.arrayBuffer()
  return performance.now() - started
}

const results: Record<string, unknown>[] = []
for (const path of paths) {
  const url = base.replace(/\/$/, "") + path
  for (let index = 0; index < warmup; index++) await one(url).catch(() => 0)
  const samples: number[] = []
  let error = ""
  for (let index = 0; index < total; index++) {
    try {
      samples.push(await one(url))
    } catch (cause) {
      error = cause instanceof Error ? cause.message : String(cause)
    }
  }
  samples.sort((a, b) => a - b)
  const at = (fraction: number) => Math.round((samples[Math.min(samples.length - 1, Math.floor(samples.length * fraction))] ?? -1) * 100) / 100
  results.push({ path, ok: samples.length, min: at(0), p50: at(0.5), p95: at(0.95), max: at(1), error })
}
console.log(JSON.stringify({ base, total, warmup, results }, null, 2))
