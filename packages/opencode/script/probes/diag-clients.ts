/** Diagnostic : pourquoi les clients `run` et `attach` ne produisent-ils rien dans l'env isolé ? */
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import { testProviderConfig } from "../../test/lib/test-provider"

const opencodeRoot = path.resolve(import.meta.dir, "../..")
const cliEntry = path.join(opencodeRoot, "src/index.ts")
const root = fs.mkdtempSync(path.join(os.tmpdir(), "diag-clients-"))
const home = path.join(root, "projet")
fs.mkdirSync(home, { recursive: true })

const stub = Bun.serve({
  port: 0,
  fetch(request) {
    if (!new URL(request.url).pathname.endsWith("/chat/completions")) return new Response("nf", { status: 404 })
    const chunk = (delta: object, finish: string | null) =>
      `data: ${JSON.stringify({
        id: "c",
        object: "chat.completion.chunk",
        created: 0,
        model: "test-model",
        choices: [{ index: 0, delta, finish_reason: finish }],
      })}\n\n`
    return new Response([chunk({ role: "assistant", content: "OK" }, null), chunk({}, "stop"), "data: [DONE]\n\n"].join(""), {
      headers: { "content-type": "text/event-stream" },
    })
  },
})

const env = {
  ...(process.env as Record<string, string>),
  HOME: home,
  USERPROFILE: home,
  XDG_DATA_HOME: path.join(root, "share"),
  XDG_CACHE_HOME: path.join(root, "cache"),
  XDG_CONFIG_HOME: path.join(root, "config"),
  XDG_STATE_HOME: path.join(root, "state"),
  OPENCODE_CONFIG_CONTENT: JSON.stringify(testProviderConfig(`http://127.0.0.1:${stub.port}`)),
  OPENCODE_NO_DAEMON_AUTOSTART: "1",
  OPENCODE_DISABLE_AUTOUPDATE: "1",
  OPENCODE_DISABLE_MODELS_FETCH: "1",
  OPENCODE_DISABLE_PROJECT_CONFIG: "1",
  OPENCODE_PURE: "1",
}

const probe = Bun.serve({ port: 0, fetch: () => new Response("") })
const port = probe.port
probe.stop(true)
const server = Bun.spawn(["bun", "run", "--conditions=browser", cliEntry, "serve", "--port", String(port)], {
  cwd: home,
  stdin: "ignore",
  stdout: "ignore",
  stderr: "ignore",
  env,
})
const url = `http://127.0.0.1:${port}`
const t0 = Date.now()
let up = false
while (Date.now() - t0 < 120_000) {
  try {
    if ((await fetch(`${url}/global/health`, { signal: AbortSignal.timeout(1_500) })).ok) {
      up = true
      break
    }
  } catch {}
  await Bun.sleep(300)
}
const report: Record<string, unknown> = { serverUp: up, bootMs: Date.now() - t0, port }

async function run(label: string, args: string[], cwd: string, killAfterMs: number) {
  const t = Date.now()
  const child = Bun.spawn(["bun", "run", "--conditions=browser", cliEntry, ...args], {
    cwd,
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
    env,
  })
  const out = new Response(child.stdout).text()
  const err = new Response(child.stderr).text()
  const exited = await Promise.race([child.exited, Bun.sleep(killAfterMs).then(() => "timeout" as const)])
  if (exited === "timeout") child.kill()
  await Promise.race([child.exited, Bun.sleep(3_000)])
  const [o, e] = await Promise.all([Promise.race([out, Bun.sleep(2_000).then(() => "")]), Promise.race([err, Bun.sleep(2_000).then(() => "")])])
  const clean = (value: string) => value.replace(/\u001b\[[0-9;]*m/g, "").trim()
  return { label, ms: Date.now() - t, exited, stdout: clean(o).slice(0, 700), stderr: clean(e).slice(0, 700) }
}

const session = (await fetch(`${url}/session?directory=${encodeURIComponent(home)}`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ title: "diag" }),
}).then((r) => r.json())) as { id: string }
report.sessionID = session.id

report.clients = [
  await run("run-session", ["run", "--session", session.id, "--model", "test/test-model", "Reponds OK."], opencodeRoot, 60_000),
  await run("attach", ["attach", url, "--dir", home], opencodeRoot, 60_000),
]

const messages = await fetch(`${url}/session/${session.id}/message`).then((r) => (r.ok ? r.json() : []))
report.messages = Array.isArray(messages) ? messages.map((m: any) => m?.info?.role) : messages

try {
  server.kill()
} catch {}
try {
  stub.stop(true)
} catch {}
console.log(JSON.stringify(report, null, 2))
process.exit(0)
