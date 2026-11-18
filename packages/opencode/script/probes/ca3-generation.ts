import * as path from "node:path"
/**
 * CA3 — la génération vit dans le serveur, pas dans le client.
 *
 * Preuve observée : un client **séparé** envoie un prompt puis meurt ; le serveur, lui, continue et
 * produit un message d'assistant. Si le message arrive après la mort du client, la génération ne
 * dépendait pas de lui. Contrôle négatif : serveur arrêté ⇒ plus de santé, donc l'assertion n'est pas
 * vérifiée par le vide.
 *
 * Aucune modification du dépôt ; un seul appel de modèle court (« OK »).
 */
const cwd = path.resolve(import.meta.dir, "..", "..")
const port = Number(process.argv[2] ?? 4181)
const url = `http://127.0.0.1:${port}`

if (process.argv[3] === "client") {
  // Mode client : envoie et sort immédiatement, comme un TUI qu'on ferme.
  const sessionID = process.argv[4]
  await fetch(`${url}/session/${sessionID}/prompt_async`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ parts: [{ type: "text", text: "Reponds uniquement par le mot OK." }] }),
  }).catch(() => undefined)
  process.exit(0)
}

const journal: string[] = []
const server = Bun.spawn(["bun", "--conditions=browser", "src/index.ts", "serve", "--port", String(port), "--print-logs"], {
  cwd,
  stdout: "pipe",
  stderr: "pipe",
})
async function pump(stream: ReadableStream<Uint8Array>) {
  const reader = stream.getReader()
  const decoder = new TextDecoder()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return
    for (const line of decoder.decode(value).split("\n")) if (line.trim()) journal.push(line)
  }
}
pump(server.stdout)
pump(server.stderr)

async function health(): Promise<number> {
  try {
    return (await fetch(`${url}/global/health`, { signal: AbortSignal.timeout(2000) })).status
  } catch {
    return 0
  }
}
const t0 = Date.now()
while (Date.now() - t0 < 60_000 && (await health()) !== 200) await Bun.sleep(250)

const created = (await fetch(`${url}/session`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ title: "ca3-generation" }),
}).then((r) => r.json())) as { id?: string }
const sessionID = created.id

// Le client est un PROCESSUS SEPARE : il n'est pas le serveur, et il meurt juste après l'envoi.
const client = Bun.spawn(["bun", "run", import.meta.path, String(port), "client", String(sessionID)], {
  stdout: "ignore",
  stderr: "ignore",
})
const clientExit = await Promise.race([client.exited, Bun.sleep(60_000).then(() => "timeout")])

// Après la mort du client, le serveur doit continuer seul.
let assistant: string | undefined
let status = ""
const deadline = Date.now() + 120_000
while (Date.now() < deadline) {
  const messages = (await fetch(`${url}/session/${sessionID}/message`, { signal: AbortSignal.timeout(5000) })
    .then((r) => (r.ok ? r.json() : []))
    .catch(() => [])) as Array<{ info?: { role?: string; error?: unknown }; parts?: Array<{ type?: string; text?: string }> }>
  const found = messages.findLast((message) => message.info?.role === "assistant")
  if (found) {
    status = JSON.stringify(found.info?.error ?? "ok")
    assistant = (found.parts ?? [])
      .filter((part) => part.type === "text")
      .map((part) => part.text ?? "")
      .join(" ")
      .slice(0, 120)
    break
  }
  await Bun.sleep(1_500)
}

const report: Record<string, unknown> = {
  serverStarted: (await health()) === 200,
  sessionID,
  clientExited: clientExit !== "timeout",
  assistantMessageAfterClientDeath: assistant !== undefined,
  assistantPreview: assistant ?? null,
  assistantStatus: status || null,
  modelErrors: journal.filter((line) => /error|failed/i.test(line)).slice(-4),
}

try {
  server.kill()
} catch {}
// Le `kill` du parent `bun` ne tue pas le serveur enfant sous Windows : on arrête le processus qui
// tient réellement le port, sinon le « contrôle négatif » ne prouve rien (mesuré : santé restée à 200).
const holders = Bun.spawnSync([
  "pwsh",
  "-NoProfile",
  "-Command",
  `(Get-NetTCPConnection -LocalPort ${port} -State Listen -ErrorAction SilentlyContinue).OwningProcess | ForEach-Object { Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue }`,
])
await Bun.sleep(1_000)
const down = await Promise.race([health(), Bun.sleep(6_000).then(() => -1)])
report["negativeControl"] = { healthAfterKill: down, holderStopExit: holders.exitCode }
console.log(JSON.stringify(report, null, 2))
process.exit(0)



