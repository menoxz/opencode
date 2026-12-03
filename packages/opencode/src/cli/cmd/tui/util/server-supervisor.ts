/**
 * Superviseur du serveur local côté TUI.
 *
 * Constat du 2026-12-03 : le serveur détaché a disparu après 4 h, et la TUI a passé la journée à
 * répéter « Unable to connect. Is the computer able to access the url? » — elle réessayait, mais rien
 * ne relançait le processus. Ce module sonde `/global/health` à intervalle régulier ; après N échecs
 * consécutifs il demande au superviseur de service de relancer le serveur, sous cooldown pour ne pas
 * lancer une tempête de spawns.
 *
 * La machine à états est pure (probe/restart/now injectés) pour être testée sans réseau ni processus.
 */

export interface SupervisorEvent {
  type: "unhealthy" | "restart" | "restart-failed" | "recovered"
  failures: number
  error?: string
}

export interface SupervisorOptions {
  probe: () => Promise<boolean>
  restart: () => Promise<unknown>
  intervalMs?: number
  failuresBeforeRestart?: number
  cooldownMs?: number
  now?: () => number
  onEvent?: (event: SupervisorEvent) => void
}

export type TickResult = "ok" | "unhealthy" | "restarting" | "failed" | "cooling"

export interface Supervisor {
  tick: () => Promise<TickResult>
  start: () => void
  stop: () => void
  failures: () => number
}

export function createSupervisor(options: SupervisorOptions): Supervisor {
  const intervalMs = options.intervalMs ?? 15_000
  const threshold = Math.max(1, options.failuresBeforeRestart ?? 2)
  const cooldownMs = options.cooldownMs ?? 30_000
  const now = options.now ?? Date.now

  let failures = 0
  let nextRestartAt = 0
  let inFlight = false
  let timer: ReturnType<typeof setInterval> | undefined

  const tick = async (): Promise<TickResult> => {
    if (inFlight) return "cooling"
    inFlight = true
    try {
      let healthy = false
      try {
        healthy = await options.probe()
      } catch {
        healthy = false
      }
      if (healthy) {
        const recovered = failures >= threshold
        failures = 0
        if (recovered) options.onEvent?.({ type: "recovered", failures: 0 })
        return "ok"
      }

      failures += 1
      options.onEvent?.({ type: "unhealthy", failures })
      if (failures < threshold) return "unhealthy"
      if (now() < nextRestartAt) return "cooling"

      nextRestartAt = now() + cooldownMs
      const seen = failures
      failures = 0
      options.onEvent?.({ type: "restart", failures: seen })
      try {
        await options.restart()
        return "restarting"
      } catch (error) {
        options.onEvent?.({
          type: "restart-failed",
          failures: seen,
          error: error instanceof Error ? error.message : String(error),
        })
        return "failed"
      }
    } finally {
      inFlight = false
    }
  }

  return {
    tick,
    start() {
      if (timer) return
      timer = setInterval(() => {
        void tick()
      }, intervalMs)
      ;(timer as unknown as { unref?: () => void }).unref?.()
    },
    stop() {
      if (!timer) return
      clearInterval(timer)
      timer = undefined
    },
    failures: () => failures,
  }
}

export * as ServerSupervisor from "./server-supervisor"
