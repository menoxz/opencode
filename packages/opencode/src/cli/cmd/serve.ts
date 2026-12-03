import { Effect } from "effect"
import { Server } from "../../server/server"
import { effectCmd } from "../effect-cmd"
import { ensureDaemonStarted } from "@/daemon/autostart"
import { withNetworkOptions, resolveNetworkOptions, validateNetworkAuthentication } from "../network"
import { Flag } from "@opencode-ai/core/flag/flag"
import * as Log from "@opencode-ai/core/util/log"
import { InstallationVersion } from "@opencode-ai/core/installation/version"
import { exitLine } from "../serve-lifecycle"

export const ServeCommand = effectCmd({
  command: "serve",
  builder: (yargs) => withNetworkOptions(yargs),
  describe: "starts a headless opencodev2 server",
  // Server loads instances per-request via x-opencode-directory header — no
  // need for an ambient project InstanceContext at startup.
  instance: false,
  handler: Effect.fn("Cli.serve")(function* (args) {
    ensureDaemonStarted()
    const opts = yield* resolveNetworkOptions(args)
    validateNetworkAuthentication(opts.hostname, Flag.OPENCODE_SERVER_PASSWORD)
    const server = yield* Effect.promise(() => Server.listen(opts))
    console.log(`opencodev2 server listening on http://${server.hostname}:${server.port}`)

    // Journal de vie : sans lui, une disparition du serveur ne laisse aucune trace (mesuré le
    // 2026-12-03 : 4 h d'uptime, puis plus une ligne, aucun événement Windows). Le formateur est pur
    // (`serve-lifecycle.ts`) ; ici on branche les signaux et `exit`.
    const startedAt = Date.now()
    const lifecycle = Log.create({ service: "serve.lifecycle" })
    lifecycle.info("serve started", { version: InstallationVersion, port: server.port })
    let reported = false
    const report = (facts: { code?: number; signal?: string }) => {
      if (reported) return
      reported = true
      lifecycle.warn("serve exiting", exitLine({ startedAt, now: Date.now(), port: server.port, ...facts }))
    }
    // Battement de cœur : il borne la fenêtre d'une disparition et laisse une trace de la mémoire
    // juste avant. Sur Windows, un `TerminateProcess` externe ne peut être journalisé par la victime
    // (aucun handler ne tourne) : c'est ce battement, et le superviseur côté TUI, qui rendent la
    // prochaine panne datable et réparable.
    const heartbeat = setInterval(() => {
      const memory = process.memoryUsage()
      lifecycle.info("serve heartbeat", {
        uptimeMs: Date.now() - startedAt,
        rssMb: Math.round(memory.rss / 1024 / 1024),
        heapUsedMb: Math.round(memory.heapUsed / 1024 / 1024),
      })
    }, 5 * 60_000)
    ;(heartbeat as unknown as { unref?: () => void }).unref?.()

    process.once("exit", (code) => report({ code }))
    for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) {
      process.once(signal, () => {
        report({ signal })
        process.exit(0)
      })
    }

    yield* Effect.never
  }),
})
