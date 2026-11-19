// E2E du harnais headless : le serveur détient les sessions, le CLI s'y rattache.
//
// Critères du besoin `docs/architecture/headless-sessions/01-BESOIN.md` :
//   CA1 — le client n'héberge pas de serveur : avec un serveur vivant, `attach` n'en démarre pas un.
//   CA2 — toute invocation de session passe par le chemin d'attache.
//   CA3 — une génération lancée par un client ne meurt pas avec lui.
//   CA4 — la reprise vise la session active du projet courant, et rien d'un autre projet.
//   CA6/CA7 — modifier un SKILL.md ou un agent APRÈS le démarrage produit un lot de rechargement
//             journalisé, sans redémarrage, avec un seul propriétaire d'observation.
//
// ── Pourquoi la preuve passe par un proxy et non par la sortie du client ──────────────────────────
// Mesuré sur cette machine (sonde `script/probes/diag-clients.ts`, 2026-11-18) :
//   • le serveur met 66 s à répondre au premier `/global/health` ;
//   • un client CLI met plus de 62 s à démarrer (transpilation des dépendances du TUI) ;
//   • `run` a bien envoyé son prompt (messages `user` puis `assistant` en base) alors que son
//     stdout ET son stderr sont restés **vides**.
// La sortie du client n'est donc pas une surface d'observation fiable ici : le TUI prend la main sur
// le terminal. En revanche la **décision de reprise laisse une trace côté serveur** — `attach`
// interroge `/session?roots=true&limit=…&directory=…` puis valide la session choisie par un
// `GET /session/<id>`. Un proxy placé devant le serveur capture ces deux requêtes : c'est la preuve,
// elle est re-observable, et elle ne dépend pas du rendu.
import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import { testProviderConfig } from "../lib/test-provider"

const opencodeRoot = path.resolve(import.meta.dir, "../../")
const cliEntry = path.join(opencodeRoot, "src/index.ts")

// Le dossier de travail est créé dans `beforeAll`, jamais au chargement du module : le fichier est
// évalué par d'autres chemins que la suite (diagnostics, typecheck) et un `mkdtempSync` de niveau
// module y laissait un dossier par évaluation — 9 résidus mesurés le 2026-11-19.
let root = ""
let home = ""
let skillDir = ""
let agentDir = ""

const journal: string[] = []
let stub: ReturnType<typeof Bun.serve>
let server: { pid: number; kill: () => void } | undefined
let url = ""
let proxy: ReturnType<typeof Bun.serve>
let proxyUrl = ""
/** Chaque requête vue par le proxy : méthode, chemin et query. */
const seen: Array<{ method: string; path: string; query: string }> = []
/** Clients CLI lancés : arrêtés dans `afterAll` même si un test a échoué avant de les tuer. */
const clients: Array<{ pid: number }> = []

/** Prompt qui déclenche la réponse lente : la fenêtre où tuer le client. */
const SLOW_PROMPT = "reponds lentement"
const SLOW_TEXT = "OK-SLOW-E2E"
const SLOW_FIRST_CHUNK_MS = 12_000
/** Instant où le faux modèle a reçu une requête : la génération est engagée côté serveur. */
let completionReceivedAt: number | undefined

function startStub() {
  return Bun.serve({
    port: 0,
    async fetch(request) {
      if (!new URL(request.url).pathname.endsWith("/chat/completions")) return new Response("not found", { status: 404 })
      const slow = (await request.text()).includes(SLOW_PROMPT)
      completionReceivedAt = Date.now()
      // Le flux lent n'existe que pour CA3 : le serveur doit finir une génération que plus personne n'écoute.
      if (slow) await Bun.sleep(SLOW_FIRST_CHUNK_MS)
      const content = slow ? SLOW_TEXT : "OK"
      const chunk = (delta: object, finish: string | null) =>
        `data: ${JSON.stringify({
          id: "chatcmpl-e2e",
          object: "chat.completion.chunk",
          created: 0,
          model: "test-model",
          choices: [{ index: 0, delta, finish_reason: finish }],
        })}\n\n`
      return new Response([chunk({ role: "assistant", content }, null), chunk({}, "stop"), "data: [DONE]\n\n"].join(""), {
        headers: { "content-type": "text/event-stream" },
      })
    },
  })
}

function isolatedEnv(): Record<string, string> {
  return {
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
}

async function health(): Promise<number> {
  try {
    return (await fetch(`${url}/global/health`, { signal: AbortSignal.timeout(2_000) })).status
  } catch {
    return 0
  }
}

async function waitFor<T>(
  check: () => Promise<T | undefined>,
  timeoutMs: number,
  intervalMs = 500,
): Promise<T | undefined> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const value = await check()
    if (value !== undefined) return value
    await Bun.sleep(intervalMs)
  }
  return undefined
}

function spawnClient(args: string[]) {
  const child = Bun.spawn(["bun", "run", "--conditions=browser", cliEntry, ...args], {
    // Depuis `packages/opencode` : seul dossier d'où le TUI résout `react`.
    cwd: opencodeRoot,
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
    env: isolatedEnv(),
  })
  let live = true
  child.exited.then(() => {
    live = false
  })
  clients.push({ pid: child.pid })
  return {
    pid: child.pid,
    output: Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text()])
      .then(([out, err]) => (out + err).replace(/\u001b\[[0-9;]*m/g, ""))
      .catch(() => ""),
    kill: async () => {
      if (!live) return false
      child.kill()
      await Promise.race([child.exited, Bun.sleep(5_000)])
      return true
    },
  }
}

type Message = { info?: { role?: string }; parts?: Array<{ type?: string; text?: string }> }

async function readMessages(sessionID: string): Promise<Message[]> {
  try {
    const response = await fetch(`${url}/session/${sessionID}/message`, { signal: AbortSignal.timeout(5_000) })
    return response.ok ? ((await response.json()) as Message[]) : []
  } catch {
    return []
  }
}

async function createSession(directory: string, title: string): Promise<string> {
  const response = await fetch(`${url}/session?directory=${encodeURIComponent(directory)}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ title }),
  })
  expect(response.status).toBeLessThan(300)
  return ((await response.json()) as { id: string }).id
}

/** Lance `attach` sur le proxy, attend la requête de résolution, tue le client, rend le trafic vu. */
async function attachThroughProxy(directory: string) {
  const from = seen.length
  const client = spawnClient(["attach", proxyUrl, "--dir", directory])
  const resolved = await waitFor(async () => {
    // La résolution se reconnaît à `roots=true` sur la liste des sessions.
    return seen.slice(from).some((entry) => entry.path.endsWith("/session") && entry.query.includes("roots=true"))
      ? true
      : undefined
  }, 150_000)
  // La validation de la session choisie vient APRÈS le bootstrap du TUI : on l'attend, on ne dort pas.
  const validated = await waitFor(async () => {
    return seen.slice(from).some((entry) => /\/session\/ses_[A-Za-z0-9]+$/.test(entry.path)) ? true : undefined
  }, 120_000)
  await client.kill()
  return { resolved, validated, traffic: seen.slice(from), output: await client.output }
}

beforeAll(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), "headless-e2e-"))
  home = path.join(root, "projet")
  skillDir = path.join(home, ".opencode", "skill", "probe")
  agentDir = path.join(home, ".opencode", "agent")
  fs.mkdirSync(skillDir, { recursive: true })
  fs.mkdirSync(agentDir, { recursive: true })

  stub = startStub()
  const probe = Bun.serve({ port: 0, fetch: () => new Response("") })
  const port = probe.port
  probe.stop(true)

  const child = Bun.spawn(
    ["bun", "run", "--conditions=browser", cliEntry, "serve", "--port", String(port), "--print-logs"],
    { cwd: home, stdin: "ignore", stdout: "pipe", stderr: "pipe", env: isolatedEnv() },
  )
  server = { pid: child.pid, kill: () => child.kill() }
  url = `http://127.0.0.1:${port}`

  const pump = async (stream: ReadableStream<Uint8Array>) => {
    const reader = stream.getReader()
    const decoder = new TextDecoder()
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return
      for (const line of decoder.decode(value).split("\n")) if (line.trim()) journal.push(line)
    }
  }
  void pump(child.stdout)
  void pump(child.stderr)

  // Le proxy : relaie tout vers `url` et retient (méthode, chemin, query).
  proxy = Bun.serve({
    port: 0,
    async fetch(request) {
      const incoming = new URL(request.url)
      seen.push({ method: request.method, path: incoming.pathname, query: incoming.search })
      const target = `${url}${incoming.pathname}${incoming.search}`
      const forwarded = new Request(target, {
        method: request.method,
        headers: request.headers,
        body: request.method === "GET" || request.method === "HEAD" ? undefined : await request.arrayBuffer(),
      })
      return fetch(forwarded)
    },
  })
  proxyUrl = `http://127.0.0.1:${proxy.port}`

  const up = await waitFor(async () => ((await health()) === 200 ? true : undefined), 180_000)
  if (!up) throw new Error(`serve n'a pas démarré sur ${url}`)
}, 240_000)

afterAll(async () => {
  // Si `beforeAll` a échoué avant de créer le dossier, il n'y a rien à démonter.
  if (!root) return
  // Un client laissé vivant par un test en échec tiendrait le dossier : on le tue avant de le retirer.
  for (const client of clients) {
    try {
      Bun.spawnSync(["taskkill", "/PID", String(client.pid), "/T", "/F"], { stdout: "ignore", stderr: "ignore" })
    } catch {}
  }
  // Windows : tuer le parent `bun run` ne tue PAS le `serve` enfant — sans ce double arrêt la suite
  // laissait un orphelin par run (31 accumulés sur 8 runs, mesuré le 2026-11-18).
  const port = url ? Number(new URL(url).port) : 0
  // `netstat` plutôt que `Get-NetTCPConnection` : ce dernier démarre pwsh (~2 s) et faisait dépasser
  // le délai des hooks. L'état n'est pas lu : une socket en écoute a une adresse distante `:0`,
  // ce qui reste vrai quelle que soit la langue de Windows (ici « LISTENING »).
  const owners = () => {
    const out = Bun.spawnSync(["netstat", "-ano"], { stdout: "pipe", stderr: "ignore" }).stdout?.toString() ?? ""
    const pids: number[] = []
    for (const line of out.split(/\r?\n/)) {
      const match = /^\s*TCP\s+\S+:(\d+)\s+\S+:(\d+)\s+\S+\s+(\d+)\s*$/.exec(line)
      if (!match || Number(match[1]) !== port || match[2] !== "0") continue
      pids.push(Number(match[3]))
    }
    return pids
  }

  try {
    if (server) {
      Bun.spawnSync(["taskkill", "/PID", String(server.pid), "/T", "/F"], { stdout: "ignore", stderr: "ignore" })
    }
  } catch {}
  if (port > 0) {
    for (let attempt = 0; attempt < 20 && owners().length > 0; attempt++) {
      for (const pid of owners()) {
        Bun.spawnSync(["taskkill", "/PID", String(pid), "/T", "/F"], { stdout: "ignore", stderr: "ignore" })
      }
      await Bun.sleep(250)
    }
  }
  try {
    proxy?.stop(true)
    stub?.stop(true)
  } catch {}
  // Windows garde des handles (SQLite, `fs.watch`) ouverts : on retente jusqu'à 10 s, puis on
  // abandonne le résidu. Un test en échec laisse sinon un client vivant qui verrouille le dossier.
  for (let attempt = 0; attempt < 20; attempt++) {
    try {
      fs.rmSync(root, { recursive: true, force: true })
      break
    } catch {
      Bun.gc(true)
      await Bun.sleep(200)
    }
  }
  // Une fuite n'est pas un détail d'environnement : la laisser passer ferait mentir la preuve.
  expect(port > 0 ? owners() : [], `serve orphelin resté sur le port ${port}`).toEqual([])
  expect(fs.existsSync(root), `répertoire de travail non nettoyé : ${root}`).toBe(false)
}, 120_000)

describe("harnais headless — le serveur détient les sessions", () => {
  test(
    "CA2/CA4 : le client demande la résolution puis valide la session la plus récente",
    async () => {
      const older = await createSession(home, "ancienne")
      // L'horodatage doit différer : la règle départage par `time.updated`.
      await Bun.sleep(1_200)
      const newer = await createSession(home, "recente")

      const { resolved, traffic } = await attachThroughProxy(home)

      // CA2 — le client interroge le serveur : c'est le chemin d'attache, pas un serveur embarqué.
      expect(resolved, "attach doit demander la résolution de la session active").toBe(true)

      // CA4 — la demande est bornée au projet courant.
      const list = traffic.find((entry) => entry.path.endsWith("/session") && entry.query.includes("roots=true"))
      expect(list?.query).toContain("directory=")
      expect(decodeURIComponent(list?.query ?? "")).toContain(home)

      // CA4 — la session choisie est la plus récente : `attach` la valide par un GET ciblé.
      const validated = traffic
        .filter((entry) => entry.method === "GET" && /\/session\/ses_[A-Za-z0-9]+$/.test(entry.path))
        .map((entry) => entry.path.split("/").pop()!)
      expect(validated.length, `aucune validation de session vue: ${JSON.stringify(traffic.slice(0, 12))}`).toBeGreaterThan(0)
      expect(validated).toContain(newer)
      expect(validated).not.toContain(older)

      // CA1 — le serveur est le même processus, toujours en vie.
      expect(await health()).toBe(200)
    },
    240_000,
  )

  test(
    "CA4 : la demande de résolution est bornée au projet, jamais aux autres dossiers",
    async () => {
      // Une session étrangère récente existe : si la borne n'était pas le projet, elle serait choisie.
      await createSession(path.join(root, "autre-projet"), "autre projet")
      await Bun.sleep(1_200)
      await createSession(home, "projet courant")

      const { resolved, traffic } = await attachThroughProxy(home)
      expect(resolved, "attach doit demander la résolution de la session active").toBe(true)

      // La preuve est la requête elle-même : `roots=true` (pas de sous-agents) et `directory=<projet>`.
      const list = traffic.find((entry) => entry.path.endsWith("/session") && entry.query.includes("roots=true"))
      expect(list, `aucune requête de résolution vue: ${JSON.stringify(traffic.slice(0, 10))}`).toBeDefined()
      expect(decodeURIComponent(list?.query ?? "")).toContain(home)
      // Aucune requête n'a visé l'autre dossier : la borne est celle du projet courant.
      expect(traffic.some((entry) => decodeURIComponent(entry.query).includes("autre-projet"))).toBe(false)

      // CA1 — même serveur, toujours vivant.
      expect(await health()).toBe(200)
    },
    240_000,
  )

  // CA3 — la génération survit à la mort du client.
  //
  // La forme la plus dure est retenue : le prompt part par le chemin qu'emprunte le TUI
  // (`POST /session/:id/message`, réponse en flux) et la requête est **avortée** pendant que le
  // modèle travaille encore. Si le message assistant arrive complet en base alors que plus personne
  // n'écoute, la génération ne dépendait pas du client. Le faux modèle retarde sa réponse de 12 s :
  // l'abandon tombe donc toujours avant la fin (mesuré : `engaged` puis abandon, sans sommeil fixe).
  test(
    "CA3 : une génération survit à l'abandon de la requête cliente",
    async () => {
      const sessionID = await createSession(home, "generation")
      completionReceivedAt = undefined

      const controller = new AbortController()
      const pending = fetch(`${url}/session/${sessionID}/message?directory=${encodeURIComponent(home)}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ parts: [{ type: "text", text: SLOW_PROMPT }] }),
        signal: controller.signal,
      })
        // L'abandon est le geste testé : sa remontée n'est pas un échec.
        .then((response) => response.status)
        .catch(() => "aborted")

      const engaged = await waitFor(async () => (completionReceivedAt ? true : undefined), 120_000)
      expect(engaged, "le prompt doit atteindre le modèle avant qu'on tue le client").toBe(true)

      // Le client meurt ici : plus personne n'écoute la réponse.
      controller.abort()
      expect(await pending).toBe("aborted")

      const text = await waitFor(async () => {
        const messages = await readMessages(sessionID)
        const assistant = messages.findLast((message) => message.info?.role === "assistant")
        const value = (assistant?.parts ?? [])
          .filter((part) => part.type === "text")
          .map((part) => part.text ?? "")
          .join(" ")
        return value.includes(SLOW_TEXT) ? value : undefined
      }, 120_000)

      // La réponse est arrivée après la mort du client : la génération vivait dans le serveur.
      expect(
        text,
        `assistant attendu : ${JSON.stringify(
          (await readMessages(sessionID)).map((message) => ({
            role: message.info?.role,
            text: (message.parts ?? []).map((part) => part.text ?? "").join(""),
          })),
        ).slice(0, 600)}`,
      ).toContain(SLOW_TEXT)
      expect(await health()).toBe(200)
    },
    240_000,
  )

  test(
    "CA6/CA7 : un SKILL.md et un agent écrits après le démarrage sont rechargés sans redémarrage",
    async () => {
      const before = journal.length
      expect(journal.some((line) => line.includes("hot-reload owner: watching"))).toBe(true)

      fs.writeFileSync(path.join(skillDir, "SKILL.md"), "---\nname: probe\ndescription: preuve CA6\n---\n\nMARKER-A\n")
      await Bun.sleep(3_000)
      fs.writeFileSync(
        path.join(agentDir, "probe-agent.md"),
        "---\ndescription: agent de preuve CA6\nmode: subagent\n---\n\nMARKER-B\n",
      )
      await Bun.sleep(3_000)

      const after = journal.slice(before)
      expect(after.filter((line) => line.includes("hot-reload batch")).length).toBeGreaterThan(0)
      expect(after.some((line) => line.includes("SKILL.md"))).toBe(true)
      expect(after.some((line) => line.includes("probe-agent.md"))).toBe(true)
      expect(await health()).toBe(200)
    },
    120_000,
  )
})

