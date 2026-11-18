import { versionNotice } from "@/cli/cmd/tui/server-version"
import type { PortHolder } from "@/cli/server-port"

/**
 * Décision de démarrage du serveur local — **pure**, sans effet de bord ni signal.
 *
 * Règles, dans l'ordre :
 * 1. le serveur répond : on s'y **attache**, même si sa version diffère — il peut détenir une session
 *    vivante, et l'arrêter fermerait le client qui y travaille (incident du 2026-11-18) ;
 * 2. le port est tenu par un serveur opencodev2 qui ne répond pas encore : on **attend** son boot au
 *    lieu d'engendrer un second `serve` (le perdant échouait sur « Is port X in use? ») ;
 * 3. le port est tenu par un programme étranger : on **refuse** en le nommant, sans rien engendrer ;
 * 4. le port est libre : on **engendre** le serveur, sous verrou (`server-lock.ts`).
 */
export type Holder = PortHolder & { own: boolean }

export type StartupPlan =
  | { kind: "attach" }
  | { kind: "wait" }
  | { kind: "spawn" }
  | { kind: "refuse"; reason: string }

export function planServerStartup(input: {
  reachable: boolean
  holders: readonly Holder[]
  port: number
}): StartupPlan {
  if (input.reachable) return { kind: "attach" }
  if (input.holders.some((holder) => holder.own)) return { kind: "wait" }
  const foreign = input.holders[0]
  if (foreign) {
    const image = foreign.image ?? "an unknown program"
    return {
      kind: "refuse",
      reason: `Port ${input.port} is held by ${image} (pid ${foreign.pid}) — set --port or free it.`,
    }
  }
  return { kind: "spawn" }
}

/**
 * Message actionnable pour un serveur attaché d'une autre version : on le **rapporte**, on ne
 * l'arrête pas. `undefined` quand il n'y a rien à dire (même version, ou serveur muet).
 */
export function attachNotice(input: { client: string; served?: string; holder?: { pid: number } }): string | undefined {
  const notice = versionNotice(input.client, input.served)
  if (!notice) return undefined
  return input.holder ? `${notice} (pid ${input.holder.pid})` : notice
}

export * as ServerStartup from "./server-startup"
