import { spawn } from "node:child_process"
import { closeSync, openSync } from "node:fs"
import { Global } from "@opencode-ai/core/global"
import { cmd } from "../cmd"
import { UI } from "@/cli/ui"
import { win32DisableProcessedInput, win32InstallCtrlCGuard } from "./win32"
import { TuiConfig } from "@/cli/cmd/tui/config/tui"
import { errorMessage } from "@/util/error"
import { validateSession } from "./validate-session"
import { ServerAuth } from "@/server/auth"
import { ensureDaemonStarted } from "@/daemon/autostart"
import { SERVER_LOCK_TTL_MS, acquireServerLock } from "@/cli/server-lock"
import { DevSource } from "@/dev/source"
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

function serverCommand(): string[] {
  // In development the background server must be the source entrypoint: spawning `opencodev2` here
  // would silently serve the last deployed build instead of the working tree.
  const root = DevSource.root()
  if (root) return DevSource.runner(root)
  const exe = process.execPath
  const binary =
    exe.endsWith("opencodev2.exe") || exe.endsWith("opencodev2") || exe.endsWith("opencode.exe") || exe.endsWith("opencode")
      ? exe
      : "opencodev2"
  return [binary]
}

/**
 * Engendre le serveur détaché.
 *
 * `OPENCODE_WATCH` est posé pour que l'enfant ne se relance pas lui-même sous `bun --watch` : en mode
 * source, le rechargement du code serveur se fait par un `serve` explicite (voir `index.ts`), jamais
 * par le serveur qu'une TUI engendre pour elle-même — sinon chaque édition des sources couperait le
 * client en pleine session.
 */
function spawnServer(port: number, listener: readonly string[]) {
  const [command, ...prefix] = serverCommand()
  // `stdio: "ignore"` jetait la seule trace d'une mort silencieuse du serveur : la TUI
  // sortait ensuite sur « Unable to connect » sans cause lisible (mesuré le 2026-11-26,
  // deux fois en une matinée). Le serveur garde donc sa propre sortie dans un fichier,
  // en plus des logs applicatifs, pour que la prochaine sortie laisse son motif.
  const logFile = `${Global.Path.log}/server-child.log`
  const fd = openSync(logFile, "a")
  try {
    spawn(command, [...prefix, "serve", "--port", String(port), ...listener], {
      detached: true,
      stdio: ["ignore", fd, fd],
      windowsHide: true,
      env: { ...process.env, OPENCODE_WATCH: "1" },
    }).unref()
  } finally {
    closeSync(fd)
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
  const waitVersion = async () => {
    const deadline = Date.now() + BOOT_WAIT_MS
    while (Date.now() < deadline) {
      const version = await readServerVersion({ url, headers })
      if (version !== undefined) return version
      await new Promise((resolve) => setTimeout(resolve, 400))
    }
    return undefined
  }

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
    const served = await waitVersion()
    if (served !== undefined) {
      const notice = attachNotice({ client: InstallationVersion, served, holder: holders[0] })
      if (notice) UI.println(notice)
      return
    }
    const holder = holders[0]!
    throw new Error(
      `The server on ${parsed.origin} does not answer (${holder.image ?? "unknown program"}, pid ${holder.pid}) — stop it or set --port`,
    )
  }

  // Un seul lancement engendre le serveur : le second voit le verrou et **attend** au lieu de
  // démarrer un second `serve` (deux bases d'état, un client attaché au perdant du port).
  const lock = acquireServerLock(port)
  try {
    if (lock.acquired) {
      UI.println(`No server at ${parsed.origin} — starting opencodev2 serve on port ${port}…`)
      spawnServer(port, listener)
    } else {
      UI.println(`Waiting for the opencodev2 server booting on port ${port}…`)
    }

    const served = await waitVersion()
    if (served !== undefined) {
      if (lock.acquired) UI.println(`Server ready at ${parsed.origin}`)
      const notice = attachNotice({ client: InstallationVersion, served })
      if (notice) UI.println(notice)
      return
    }
  } finally {
    // Libéré dès que le serveur répond (ou a échoué) : le verrou ne couvre que la fenêtre de boot.
    if (lock.acquired) lock.release()
  }
  throw new Error(
    `Timed out after ${Math.round(BOOT_WAIT_MS / 1000)} s waiting for the server at ${parsed.origin} — check that port ${port} is free`,
  )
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
      const config = await TuiConfig.get()
      const { tui } = await import("./app")

      await ensureServer(args.url, headers)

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
