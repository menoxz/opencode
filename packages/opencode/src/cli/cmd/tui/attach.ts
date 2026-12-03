import { appendFileSync, mkdirSync } from "node:fs"
import * as path from "node:path"
import { cmd } from "../cmd"
import { UI } from "@/cli/ui"
import { win32DisableProcessedInput, win32InstallCtrlCGuard } from "./win32"
import { TuiConfig } from "@/cli/cmd/tui/config/tui"
import { errorMessage } from "@/util/error"
import { validateSession } from "./validate-session"
import { ServerAuth } from "@/server/auth"
import { ensureDaemonStarted } from "@/daemon/autostart"
import { SERVER_LOCK_TTL_MS } from "@/cli/server-lock"
import * as Manager from "@/service/manager"
import { createSupervisor } from "./util/server-supervisor"
import { selectActive, toCandidate } from "@/session/active"
import { InstallationVersion } from "@opencode-ai/core/installation/version"
import { readServerVersion } from "./server-version"
import { isOwnServerImage, portHolders } from "@/cli/server-port"
import { attachNotice, planServerStartup, type Holder } from "@/cli/server-startup"

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1"])

/** Whether `url` names a server on this machine, where a local cwd is a real project folder. */
function isLocalURL(url: string): boolean {
  try {
    return LOCAL_HOSTS.has(new URL(url).hostname)
  } catch {
    return false
  }
}

function serverReachable(url: string, headers?: RequestInit["headers"]): Promise<boolean> {
  // Any HTTP response means a server is up (401 = up but auth required) — only
  // a network-level failure means nothing is listening.
  return fetch(`${url}/config`, { headers, signal: AbortSignal.timeout(1500) }).then(
    () => true,
    () => false,
  )
}

/** Attente maximale d'un boot : 12 473 ms mesurés à froid depuis les sources (voir `server-lock.ts`). */
const BOOT_WAIT_MS = SERVER_LOCK_TTL_MS

function localHolders(port: number): Promise<Holder[]> {
  return portHolders(port).then((holders) =>
    holders.map((holder) => ({ ...holder, own: isOwnServerImage(holder.image) })),
  )
}

/**
 * Démarre le serveur local s'il n'écoute pas encore, et attend qu'il réponde.
 *
 * `listener` porte les options d'écoute de l'invocation (`--hostname`, `--mdns`, `--cors`…) : les
 * perdre ferait un serveur qui n'écoute pas là où le client qui vient de le lancer l'appelle.
 *
 * Le client **n'arrête jamais** un serveur qu'il trouve : il s'y attache, même s'il sert une autre
 * version — ce serveur peut détenir une session vivante. Il attend le boot d'un serveur qui tient déjà
 * le port, refuse en nommant un programme étranger, et n'engendre un `serve` que si le port est libre.
 * La décision pure est dans `cli/server-startup.ts`.
 */
export async function ensureServer(
  url: string,
  headers?: RequestInit["headers"],
  listener: readonly string[] = [],
): Promise<void> {
  const parsed = new URL(url)
  if (!LOCAL_HOSTS.has(parsed.hostname)) return

  const port = Number(parsed.port)
  const reachable = await serverReachable(url, headers)
  if (!reachable && !port) {
    throw new Error(
      `Server not reachable at ${url} and port is unknown — specify one, e.g. http://localhost:4096`,
    )
  }

  const holders = reachable ? [] : await localHolders(port)
  const plan = planServerStartup({ reachable, holders, port })

  if (plan.kind === "refuse") throw new Error(plan.reason)

  if (plan.kind === "attach") {
    const served = await readServerVersion({ url, headers })
    const notice = attachNotice({ client: InstallationVersion, served })
    if (notice) {
      // Un écart de version est rapporté, jamais corrigé par un arrêt : ce serveur peut tenir une session.
      const holder = (await localHolders(port))[0]
      UI.println(attachNotice({ client: InstallationVersion, served, holder }) ?? notice)
    }
    return
  }

  if (plan.kind === "wait") {
    // Le port est tenu par un serveur opencodev2 : on attend son boot au lieu d'en engendrer un second.
    UI.println(`Waiting for the opencodev2 server booting on port ${port}…`)
    const status = await Manager.waitReady({ port, timeoutMs: BOOT_WAIT_MS })
    const notice = attachNotice({ client: InstallationVersion, served: status.version })
    if (notice) UI.println(notice)
    return
  }

  // Le service possède le serveur : le client ne l'engendre plus lui-même. Verrou, spawn, attente
  // du boot et état (`service.json`) vivent dans `service/manager.ts`, ce qui rend `service stop`
  // possible — sans état possédé, aucun arrêt n'est autorisé.
  UI.println(`No server at ${parsed.origin} — starting opencodev2 service on port ${port}…`)
  try {
    const status = await Manager.start({ port, listener, timeoutMs: BOOT_WAIT_MS })
    UI.println(`Server ready at ${parsed.origin}`)
    const notice = attachNotice({ client: InstallationVersion, served: status.version })
    if (notice) UI.println(notice)
  } catch (error) {
    throw new Error(errorMessage(error))
  }
}

/**
 * La session que le TUI reprend quand l'utilisateur n'en a nommé aucune.
 *
 * Interrogation du **serveur** (qui détient les sessions), restreinte au projet courant : `roots=true`
 * écarte les sessions enfant (sous-agents), `directory` écarte les autres projets. La règle de choix
 * vit dans `session/active.ts` (pure, testée). Toute défaillance rend `undefined` : on retombe alors
 * sur l'ancien comportement (écran d'accueil / `--continue` côté client) plutôt que d'échouer.
 */
async function resolveActiveSession(input: {
  url: string
  directory?: string
  headers?: RequestInit["headers"]
}): Promise<string | undefined> {
  try {
    const query = new URLSearchParams({ roots: "true", limit: "5" })
    if (input.directory) query.set("directory", input.directory)
    const statusURL = `${input.url}/session/status${
      input.directory ? `?directory=${encodeURIComponent(input.directory)}` : ""
    }`
    const [sessions, status] = await Promise.all([
      fetch(`${input.url}/session?${query}`, { headers: input.headers, signal: AbortSignal.timeout(3000) }).then(
        (res) => (res.ok ? (res.json() as Promise<Array<{ id: string; time?: { updated?: number } }>>) : []),
      ),
      fetch(statusURL, { headers: input.headers, signal: AbortSignal.timeout(3000) }).then(
        async (res): Promise<Record<string, { type?: string }>> =>
          res.ok ? ((await res.json()) as Record<string, { type?: string }>) : {},
      ),
    ])
    return selectActive(sessions.map((info) => toCandidate(info, status[info.id])))?.id
  } catch {
    return undefined
  }
}

export const AttachCommand = cmd({
  command: "attach <url>",
  describe: "attach to a running opencodev2 server",
  builder: (yargs) =>
    yargs
      .positional("url", {
        type: "string",
        describe: "http://localhost:4096",
        demandOption: true,
      })
      .option("dir", {
        type: "string",
        description: "directory to run in",
      })
      .option("continue", {
        alias: ["c"],
        describe: "continue the last session",
        type: "boolean",
      })
      .option("session", {
        alias: ["s"],
        type: "string",
        describe: "session id to continue",
      })
      .option("fork", {
        type: "boolean",
        describe: "fork the session when continuing (use with --continue or --session)",
      })
      .option("model", {
        alias: ["m"],
        type: "string",
        describe: "model to use in the format of provider/model",
      })
      .option("agent", {
        type: "string",
        describe: "agent to use",
      })
      .option("prompt", {
        type: "string",
        describe: "prompt to send once the session is open",
      })
      .option("new", {
        alias: ["n"],
        type: "boolean",
        describe: "start a new session instead of resuming the active one",
      })
      .option("password", {
        alias: ["p"],
        type: "string",
        describe: "basic auth password (defaults to OPENCODE_SERVER_PASSWORD)",
      })
      .option("username", {
        alias: ["u"],
        type: "string",
        describe: "basic auth username (defaults to OPENCODE_SERVER_USERNAME or 'opencode')",
      }),
  handler: async (args) => {
    const unguard = win32InstallCtrlCGuard()
    try {
      win32DisableProcessedInput()

      // Ensure the single background daemon is up (fire-and-forget, never fails).
      ensureDaemonStarted()

      if (args.fork && !args.continue && !args.session) {
        UI.error("--fork requires --continue or --session")
        process.exitCode = 1
        return
      }

      const directory = (() => {
        if (args.dir) {
          try {
            process.chdir(args.dir)
            return process.cwd()
          } catch {
            // If the directory doesn't exist locally (remote attach), pass it through.
            return args.dir
          }
        }
        // Attaching to a LOCAL server from a folder: that folder is the project the TUI addresses.
        // Sending no directory at all made every instance-scoped route fall back to the server's
        // own cwd — a permission reply answered on the wrong instance and the panel did nothing.
        if (isLocalURL(args.url)) return process.cwd()
        // A remote server has its own filesystem, where a local cwd names nothing.
        return undefined
      })()
      const headers = ServerAuth.headers({ password: args.password, username: args.username })

      // Deux attentes indépendantes, menées ensemble : le boot du serveur (spawn + 1,6 s mesurés à
      // froid) et le chargement du renderer (~1,25 s mesurés) ne doivent pas s'additionner. Le
      // `catch` évite un rejet non géré si le renderer échoue avant l'`await` ; l'erreur réelle
      // remonte au même endroit qu'avant.
      const ensured = ensureServer(args.url, headers)
      ensured.catch(() => {})
      const config = await TuiConfig.get()
      const { tui } = await import("./app")
      await ensured

      // Le serveur peut mourir sans client (mesuré le 2026-12-03 : 4 h de vie puis disparition
      // silencieuse). La TUI le sonde et le relance au lieu de répéter « Unable to connect ».
      const serverPort = Number(new URL(args.url).port)
      if (isLocalURL(args.url) && Number.isFinite(serverPort) && serverPort > 0) {
        createSupervisor({
          probe: async () => {
            try {
              const response = await fetch(`${args.url}/global/health`, { signal: AbortSignal.timeout(1500) })
              return response.ok
            } catch {
              return false
            }
          },
          restart: () => Manager.ensure({ port: serverPort }),
          // Trace fichier : sans elle, un redémarrage lent (4 min mesurées le 2026-12-03) n'a
          // aucune explication — la TUI n'écrit pas de journal.
          onEvent: (event) => {
            try {
              const file = Manager.supervisorLogPath()
              mkdirSync(path.dirname(file), { recursive: true })
              appendFileSync(file, JSON.stringify({ at: new Date().toISOString(), url: args.url, ...event }) + "\n")
            } catch {
              // Une trace manquante ne doit pas empêcher la supervision.
            }
            if (event.type === "restart") UI.println("Server stopped answering — restarting it…")
            if (event.type === "restart-failed") UI.println(`Server restart failed: ${event.error ?? "unknown"}`)
          },
        }).start()
      }

      // Sans `-s` et sans `--new`, on reprend la session active du projet : c'est ce qu'on attend d'un
      // TUI qui se rattache à un serveur détenant déjà les sessions. `-s` garde la priorité absolue.
      const sessionID =
        args.session ?? (args.new ? undefined : await resolveActiveSession({ url: args.url, directory, headers }))
      if (sessionID) UI.println(`Resuming session ${sessionID}`)

      try {
        await validateSession({
          url: args.url,
          sessionID,
          directory,
          headers,
        })
      } catch (error) {
        UI.error(errorMessage(error))
        process.exitCode = 1
        return
      }

      await tui({
        url: args.url,
        config,
        args: {
          // La reprise est résolue ici : le repli client (`continue`) ne sert plus qu'au cas où la
          // résolution aurait échoué, pour ne pas dégrader le comportement d'avant.
          continue: args.continue && sessionID === undefined,
          sessionID,
          fork: args.fork,
          model: args.model,
          agent: args.agent,
          prompt: args.prompt,
          new: args.new,
        },
        directory,
        headers,
      })
    } finally {
      unguard?.()
    }
  },
})
