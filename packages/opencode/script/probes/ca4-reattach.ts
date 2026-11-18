/**
 * CA4 — le rattachement vise la BONNE session, prouvé au niveau client/serveur (pas à l'écran).
 *
 * Deux sessions sont créées, on en touche une (la plus récemment mise à jour). On lance `attach` et on
 * capture stdout+stderr du client : la ligne `Resuming session <id>` doit nommer celle-là. Un dossier
 * d'un autre projet est ensuite visé pour vérifier que la sélection reste bornée au projet.
 */
import * as fs from "node:fs"
import * as path from "node:path"

const cwd = path.resolve(import.meta.dir, "..", "..")
const port = Number(process.argv[2] ?? 4201)
const url = `http://127.0.0.1:${port}`
const report: Record<string, unknown> = {}

const server = Bun.spawn(["bun", "--conditions=browser", "src/index.ts", "serve", "--port", String(port)], {
  cwd,
  stdout: "ignore",
  stderr: "ignore",
})

async function health(): Promise<number> {
  try {
    return (await fetch(`${url}/global/health`, { signal: AbortSignal.timeout(2000) })).status
  } catch {
    return 0
  }
}
const t0 = Date.now()
while (Date.now() - t0 < 60_000 && (await health()) !== 200) await Bun.sleep(250)

async function createSession(title: string, directory?: string): Promise<string> {
  const query = directory ? `?directory=${encodeURIComponent(directory)}` : ""
  const session = (await fetch(`${url}/session${query}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ title }),
  }).then((r) => r.json())) as { id: string }
  return session.id
}

const older = await createSession("ca4-ancienne")
await Bun.sleep(1_200) // l'horodatage doit différer : la règle départage par `time.updated`
const newer = await createSession("ca4-recente")
report.created = { older, newer }

async function attach(directory: string) {
  const client = Bun.spawn(["bun", "--conditions=browser", "src/index.ts", "attach", url, "--dir", directory], {
    cwd,
    stdout: "pipe",
    stderr: "pipe",
    stdin: "ignore",
  })
  const timer = setTimeout(() => {
    try {
      process.kill(client.pid)
    } catch {}
  }, 12_000)
  const out = await new Response(client.stdout).text()
  const err = await new Response(client.stderr).text()
  clearTimeout(timer)
  const clean = (value: string) => value.replace(/\u001b\[[0-9;]*m/g, "").trim()
  return {
    resumed: /Resuming session (\S+)/.exec(clean(out) + clean(err))?.[1] ?? null,
    stdout: clean(out).slice(0, 300),
    stderr: clean(err).slice(0, 300),
  }
}

report.attachProject = await attach("C:\\jeanluc\\opencode-fork\\packages\\opencode")
report.expectedNewer = newer
report.attachedToActiveSession = report.attachProject["resumed"]
report.matchesActive = report.attachProject["resumed"] === newer

// Un dossier sans session ne doit jamais hériter de celle d'un autre projet.
const other = fs.mkdtempSync(path.join("C:\\Users\\jeanl\\AppData\\Local\\Temp\\opencodev2\\", "ca4-autre-"))
const otherSession = await createSession("ca4-autre-projet", other)
report.attachOtherProject = await attach(other)
report.otherSession = otherSession
report.boundedToProject = report.attachOtherProject["resumed"] === otherSession

try {
  server.kill()
} catch {}
await Bun.spawnSync([
  "pwsh",
  "-NoProfile",
  "-Command",
  `(Get-NetTCPConnection -LocalPort ${port} -State Listen -ErrorAction SilentlyContinue).OwningProcess | ForEach-Object { Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue }`,
])
fs.rmSync(other, { recursive: true, force: true })
console.log(JSON.stringify(report, null, 2))
process.exit(0)


