/**
 * CA6/CA7 — preuve observable : le propriétaire unique observe la config du harnais et un changement
 * est dispatché **sans redémarrer** le serveur.
 *
 * Le serveur est lancé depuis `packages/opencode` (seule invocation qui résout `react`), donc
 * `armProcessOwner` surveille `<ce dossier>/.opencode`. La sonde y crée donc ses deux artefacts, puis
 * **les supprime** : rien ne reste dans le dépôt.
 */
import * as fs from "node:fs"
import * as path from "node:path"

const cwd = path.resolve(import.meta.dir, "..", "..")
const project = path.join(cwd, ".opencode")
const port = Number(process.argv[2] ?? 4151)
const url = `http://127.0.0.1:${port}`

const skillDir = path.join(project, "skill", "probe")
const agentDir = path.join(project, "agent")
// Répertoires créés AVANT le démarrage : c'est la disposition réelle d'un projet (un `.opencode` ne
// surgit pas du néant), et cela permet au propriétaire d'armer le bon niveau.
fs.mkdirSync(skillDir, { recursive: true })
fs.mkdirSync(agentDir, { recursive: true })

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
const started = (await health()) === 200
const watchedAtBoot = journal.filter((line) => line.includes("hot-reload owner: watching"))

// Écritures APRÈS le démarrage : aucun redémarrage ne peut les avoir chargées.
fs.writeFileSync(path.join(skillDir, "SKILL.md"), "---\nname: probe\ndescription: preuve CA6\n---\n\nMARKER-A\n")
await Bun.sleep(3_000)
const afterSkill = journal.length
fs.writeFileSync(path.join(agentDir, "probe-agent.md"), "---\ndescription: agent de preuve CA6\nmode: subagent\n---\n\nMARKER-B\n")
await Bun.sleep(3_000)

const report = {
  serverStarted: started,
  journalLines: journal.length,
  watchedAtBoot,
  batchesTotal: journal.filter((line) => line.includes("hot-reload batch")).length,
  batchAfterSkillWrite: journal.slice(afterSkill).filter((line) => line.includes("hot-reload batch")).length,
  linesMentioningSkill: journal.filter((line) => line.includes("SKILL.md")).slice(0, 3),
  linesMentioningAgent: journal.filter((line) => line.includes("probe-agent.md")).slice(0, 3),
  cooldownSeen: journal.filter((line) => line.includes("cooldown")).length,
}

try {
  server.kill()
} catch {}
await Bun.sleep(500)

// Nettoyage : la sonde ne laisse rien dans le dépôt.
fs.rmSync(path.join(project, "skill"), { recursive: true, force: true })
fs.rmSync(path.join(project, "agent"), { recursive: true, force: true })
console.log(JSON.stringify(report, null, 2))
process.exit(0)


