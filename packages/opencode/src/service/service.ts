/**
 * Cycle de vie du service opencodev2 — **décisions pures**.
 *
 * Pourquoi ce module existe : le fork engendrait son serveur depuis le client (TUI), sans état
 * possédé, sans arrêt explicite. L'officiel 2.x expose au contraire un service géré
 * (`service start|stop|status`) dont les sessions survivent au client. Ce fichier porte la
 * décision, sans disque ni réseau, pour qu'elle soit testable sans lancer un processus.
 *
 * Règles de sûreté (mesurées, cf. docs/HARNESS.md) :
 * 1. un serveur qui répond n'est **jamais** arrêté par un client — il peut détenir une session vivante ;
 * 2. `stop` ne tue qu'un PID **nommé par l'état du service** et cohérent avec le titulaire du port ;
 * 3. un programme étranger est **nommé**, jamais arrêté ;
 * 4. un serveur non possédé (lancé à la main, ou par une version antérieure) est **refusé** :
 *    l'utilisateur garde la main.
 */
import { planServerStartup, type Holder, type StartupPlan } from "@/cli/server-startup"

/** État durable du service : le seul titre de propriété pour `stop`. */
export interface ServiceRecord {
  pid: number
  port: number
  url: string
  version?: string
  /** ms epoch. */
  startedAt: number
}

export type ServiceState = "served" | "booting" | "stopped"

export type StopPlan =
  | { kind: "stop"; pid: number }
  | { kind: "not-running" }
  | { kind: "refuse"; reason: string }

/** Sérialisation stable : une seule forme écrite sur disque, une seule relue. */
export function encodeRecord(record: ServiceRecord): string {
  return JSON.stringify(record)
}

/**
 * Relit un état. Toute forme inattendue rend `undefined` : un état illisible ne doit jamais
 * devenir un droit d'arrêter un processus.
 */
export function decodeRecord(raw: string): ServiceRecord | undefined {
  try {
    const value: unknown = JSON.parse(raw)
    if (!value || typeof value !== "object") return undefined
    const record = value as Partial<ServiceRecord>
    if (typeof record.pid !== "number" || !Number.isFinite(record.pid) || record.pid <= 0) return undefined
    if (typeof record.port !== "number" || !Number.isFinite(record.port) || record.port <= 0) return undefined
    if (typeof record.url !== "string" || record.url.length === 0) return undefined
    if (typeof record.startedAt !== "number" || !Number.isFinite(record.startedAt)) return undefined
    return {
      pid: record.pid,
      port: record.port,
      url: record.url,
      startedAt: record.startedAt,
      ...(typeof record.version === "string" && record.version.length > 0 ? { version: record.version } : {}),
    }
  } catch {
    return undefined
  }
}

/** La décision d'attache reste celle de `server-startup.ts` : une seule règle, un seul test. */
export function decideEnsure(input: {
  reachable: boolean
  holders: readonly Holder[]
  port: number
}): StartupPlan {
  return planServerStartup(input)
}

/**
 * Décision d'arrêt, dans l'ordre : rien n'écoute → rien à faire ; programme étranger → refus ;
 * serveur non possédé → refus ; état incohérent (PID de l'état ≠ titulaire) → refus ; sinon arrêt.
 */
export function decideStop(input: {
  record?: ServiceRecord
  holder?: { pid: number; image?: string }
  own: (image: string | undefined) => boolean
}): StopPlan {
  const holder = input.holder
  if (!holder) return { kind: "not-running" }
  if (!input.own(holder.image)) {
    const image = holder.image ?? "an unknown program"
    return {
      kind: "refuse",
      reason: `Port ${input.record?.port ?? "?"} is held by ${image} (pid ${holder.pid}) — not an opencodev2 server. Nothing was stopped.`,
    }
  }
  if (!input.record) {
    return {
      kind: "refuse",
      reason: `A server (pid ${holder.pid}) is listening but was not started by "opencodev2 service" — refusing to stop a process this service does not own.`,
    }
  }
  if (input.record.pid !== holder.pid) {
    return {
      kind: "refuse",
      reason: `Service record names pid ${input.record.pid} but pid ${holder.pid} holds the port — refusing an ambiguous target.`,
    }
  }
  return { kind: "stop", pid: holder.pid }
}

export * as Service from "./service"
