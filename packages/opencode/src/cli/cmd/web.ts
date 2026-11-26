import { Effect } from "effect"
import { Server } from "../../server/server"
import { UI } from "../ui"
import { effectCmd } from "../effect-cmd"
import { withNetworkOptions, resolveNetworkOptions, validateNetworkAuthentication } from "../network"
import { ensureDaemonStarted } from "@/daemon/autostart"
import { DevSource } from "@/dev/source"
import { startAppDevServer } from "@/dev/app-server"
import { Flag } from "@opencode-ai/core/flag/flag"
import { Installation } from "@/installation"
import { CliDefaultCommand } from "@/cli/default-command"
import open from "open"
import { networkInterfaces } from "os"

function getNetworkIPs() {
  const nets = networkInterfaces()
  const results: string[] = []

  for (const name of Object.keys(nets)) {
    const net = nets[name]
    if (!net) continue

    for (const netInfo of net) {
      // Skip internal and non-IPv4 addresses
      if (netInfo.internal || netInfo.family !== "IPv4") continue

      // Skip Docker bridge networks (typically 172.x.x.x)
      if (netInfo.address.startsWith("172.")) continue

      results.push(netInfo.address)
    }
  }

  return results
}

const LOOPBACK = new Set(["127.0.0.1", "localhost", "::1", "[::1]"])

/** Une adresse locale n'a pas besoin d'être publiée : le serveur peut être réutilisé tel quel. */
export function isLoopbackHost(hostname: string): boolean {
  return LOOPBACK.has(hostname.toLowerCase())
}

/**
 * Port effectif de la WebUI : `--port` explicite, sinon le port du **canal** courant. Le canal
 * source utilise 4097 et le binaire installé 4096 (`dev/source.ts`) : sans cette règle, `web` en
 * mode source visait 4096, c'est-à-dire le serveur de l'autre canal — mesuré le 2026-11-26.
 */
export function webPort(port: number, source: boolean): number {
  return Number.isInteger(port) && port > 0 ? port : CliDefaultCommand.defaultServerPort(source)
}

export const WebCommand = effectCmd({
  command: "web",
  builder: (yargs) =>
    withNetworkOptions(yargs).option("open", {
      type: "boolean",
      default: true,
      // Déclaré `open` et non `no-open` : yargs lit `--no-open` comme la négation d'une option
      // déclarée. Une option nommée `no-open` serait ignorée et `--no-open` deviendrait une option
      // inconnue (mesuré le 2026-11-26 : « Unknown argument », aide affichée, exit 0).
      describe: "open the browser (use --no-open to disable)",
    }),
  describe: "start (or reuse) the opencodev2 server and open the web interface",
  // Server loads instances per-request via x-opencode-directory header — no
  // ambient project InstanceContext needed at startup.
  instance: false,
  handler: Effect.fn("Cli.web")(function* (args) {
    ensureDaemonStarted()
    const root = DevSource.root()
    const opts = yield* resolveNetworkOptions(args)
    const port = webPort(opts.port, Installation.isLocal())

    validateNetworkAuthentication(opts.hostname, Flag.OPENCODE_SERVER_PASSWORD)

    // Adresse locale : le serveur est l'autorité, on le réutilise s'il répond et on n'en crée un
    // que s'il manque. `web` n'est alors plus un processus de plus — il rend la main une fois le
    // navigateur ouvert, et le serveur détaché (spawn d'`ensureServer`) continue de servir.
    if (isLoopbackHost(opts.hostname)) {
      const url = `http://127.0.0.1:${port}`
      const { ensureServer } = yield* Effect.promise(() => import("./tui/attach"))
      yield* Effect.promise(() =>
        ensureServer(url, undefined, CliDefaultCommand.listenerArgs(process.argv.slice(2))),
      )
      UI.empty()
      UI.println(UI.Style.TEXT_INFO_BOLD + "  Web interface:    ", UI.Style.TEXT_NORMAL, url)
      if (args.open) open(url).catch(() => {})
      return
    }

    // Adresse non locale (`--hostname 0.0.0.0`) : il faut écouter, donc servir dans ce processus.
    // `ensureServer` refuse volontairement les URL non locales (`attach.ts`).
    const server = yield* Effect.promise(() => Server.listen({ ...opts, port }))

    UI.empty()
    UI.println(UI.logo("  "))
    UI.empty()

    // Live GUI from the working tree; undefined outside a source checkout, where the server
    // keeps serving the build-time bundle (or proxying the hosted app).
    const gui = root
      ? yield* Effect.promise(() => startAppDevServer(root, { hostname: "localhost", port: server.port }))
      : undefined
    if (gui) UI.println(UI.Style.TEXT_INFO_BOLD + "  GUI from sources:  ", UI.Style.TEXT_NORMAL, gui.url)

    const localhostUrl = `http://localhost:${server.port}`
    UI.println(UI.Style.TEXT_INFO_BOLD + "  Local access:      ", UI.Style.TEXT_NORMAL, localhostUrl)

    const networkIPs = getNetworkIPs()
    for (const ip of networkIPs) {
      UI.println(UI.Style.TEXT_INFO_BOLD + "  Network access:    ", UI.Style.TEXT_NORMAL, `http://${ip}:${server.port}`)
    }

    if (opts.mdns) {
      UI.println(
        UI.Style.TEXT_INFO_BOLD + "  mDNS:              ",
        UI.Style.TEXT_NORMAL,
        `${opts.mdnsDomain}:${server.port}`,
      )
    }

    if (args.open) open(gui?.url ?? localhostUrl).catch(() => {})

    yield* Effect.never
  }),
})
