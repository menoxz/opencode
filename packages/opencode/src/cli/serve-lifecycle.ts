/**
 * Journal de vie du serveur : **pourquoi** il s'arrête.
 *
 * Constat du 2026-12-03 : un serveur `serve --port 4096` a vécu 4 h puis a disparu sans une ligne
 * de journal, sans exception JS, sans rapport Windows ni dump WER. Impossible de dire s'il a reçu un
 * signal, été tué, ou avorté au niveau natif. `serve` journalise donc désormais son démarrage, les
 * signaux reçus et son code de sortie — la prochaine disparition sera explicable.
 *
 * La mise en forme est pure pour être testée sans processus.
 */

export interface ExitFacts {
  /** ms epoch du démarrage du serveur. */
  startedAt: number
  /** ms epoch de l'arrêt constaté. */
  now: number
  port: number
  /** Code de sortie fourni par `process.on("exit")`, s'il est connu. */
  code?: number
  /** Signal qui a déclenché la sortie, s'il est connu. */
  signal?: NodeJS.Signals | string
}

export interface ExitLine {
  port: number
  uptimeMs: number
  uptimeHuman: string
  code: number | "unknown"
  signal: string | "none"
  cause: "signal" | "exit-code" | "unknown"
}

export function humanUptime(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60
  if (hours > 0) return `${hours}h${String(minutes).padStart(2, "0")}m`
  if (minutes > 0) return `${minutes}m${String(seconds).padStart(2, "0")}s`
  return `${seconds}s`
}

export function exitLine(facts: ExitFacts): ExitLine {
  const uptimeMs = Math.max(0, facts.now - facts.startedAt)
  const signal = facts.signal ?? "none"
  const code = facts.code
  const cause = signal !== "none" ? "signal" : code === undefined ? "unknown" : "exit-code"
  return {
    port: facts.port,
    uptimeMs,
    uptimeHuman: humanUptime(uptimeMs),
    code: code ?? "unknown",
    signal,
    cause,
  }
}

export * as ServeLifecycle from "./serve-lifecycle"
