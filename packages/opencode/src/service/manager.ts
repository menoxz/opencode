/**
 * Superviseur du service opencodev2 : démarrage idempotent, état, arrêt explicite.
 *
 * Le client (TUI, `run`, `web`) ne fait plus que s'attacher : c'est ce module qui possède le
 * serveur, écrit son état (`service.json`) et sait l'arrêter. Les effets sont injectables
 * (`Deps`) pour que la boucle de démarrage/arrêt soit testable sans processus ni réseau.
 */
import { spawn } from "node:child_process"
import { appendFileSync, closeSync, mkdirSync, openSync, readFileSync, unlinkSync, writeFileSync } from "node:fs"
import * as path from "node:path"
import { DevSource } from "@/dev/source"
import { daemonDir, isProcessRunning } from "@/daemon/paths"
import { portHolders } from "@/cli/server-port"
import { readServerVersion } from "@/cli/cmd/tui/server-version"
import { acquireServerLock, SERVER_LOCK_TTL_MS } from "@/cli/server-lock"
import { decideEnsure, decideStop, decodeRecord, encodeRecord, type ServiceRecord, type ServiceState } from "./service"

export interface ServiceStatus {
  url: string
  port: number
  state: ServiceState
  healthy: boolean
  version?: string
  pid?: number
}

export interface Deps {
  health(url: string): Promise<string | undefined>
  holders(port: number): Promise<{ pid: number; image?: string }[]>
  spawn(port: number, listener: readonly string[]): number | undefined
  sleep(ms: number): Promise<void>
  now(): number
  lock(port: number): { acquired: boolean; release(): void }
  readRecord(): ServiceRecord | undefined
  writeRecord(record: ServiceRecord): void
  clearRecord(): void
  kill(pid: number, signal: NodeJS.Signals): void
  alive(pid: number): boolean
  logPath(): string
  /** Trace d'une action du superviseur (arrêt demandé), lisible même si la victime ne peut rien écrire. */
  log(line: string): void
}

/** Attente maximale d'un boot : même budget que l'attache (`server-lock.ts`). */
export const BOOT_WAIT_MS = SERVER_LOCK_TTL_MS
/** Sondage rapide puis backoff jusqu'à 400 ms : le premier écran n'attend plus 400 ms fixes. */
export function pollDelay(attempt: number): number {
  return Math.min(400, 50 * Math.max(1, attempt + 1))
}

function serverCommand(): string[] {
  // En développement, le serveur doit être l'entrée source : engendrer `opencodev2` servirait le
  // dernier build déployé au lieu de l'arbre de travail.
  const root = DevSource.root()
  if (root) return DevSource.runner(root)
  const exe = process.execPath
  const binary = /(?:opencodev2|opencode)(?:\.exe)?$/i.test(exe) ? exe : "opencodev2"
  return [binary]
}

export function serviceRecordPath(dir = daemonDir()): string {
  return path.join(dir, "service.json")
}

export function serviceLogPath(dir = daemonDir()): string {
  return path.join(dir, "service.log")
}

export function supervisorLogPath(dir = daemonDir()): string {
  return path.join(dir, "supervisor.log")
}

export function serviceConfigPath(dir = daemonDir()): string {
  return path.join(dir, "service.config.json")
}

export function defaultDeps(dir = daemonDir()): Deps {
  return {
    health: (url) => readServerVersion({ url, timeoutMs: 1000 }),
    holders: (port) => portHolders(port),
    spawn(port, listener) {
      mkdirSync(dir, { recursive: true })
      const [command, ...prefix] = serverCommand()
      const fd = openSync(serviceLogPath(dir), "a")
      try {
        const child = spawn(command, [...prefix, "serve", "--port", String(port), ...listener], {
          detached: true,
          stdio: ["ignore", fd, fd],
          windowsHide: true,
          env: { ...process.env, OPENCODE_WATCH: "1" },
        })
        child.unref()
        return child.pid
      } finally {
        closeSync(fd)
      }
    },
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    now: () => Date.now(),
    lock: (port) => {
      const lock = acquireServerLock(port)
      return lock.acquired ? { acquired: true, release: lock.release } : { acquired: false, release: () => {} }
    },
    readRecord() {
      try {
        return decodeRecord(readFileSync(serviceRecordPath(dir), "utf-8"))
      } catch {
        return undefined
      }
    },
    writeRecord(record) {
      mkdirSync(dir, { recursive: true })
      writeFileSync(serviceRecordPath(dir), encodeRecord(record), "utf-8")
    },
    clearRecord() {
      try {
        unlinkSync(serviceRecordPath(dir))
      } catch {
        // Best effort : un état absent n'est pas une erreur.
      }
    },
    kill: (pid, signal) => process.kill(pid, signal),
    alive: (pid) => isProcessRunning(pid),
    logPath: () => serviceLogPath(dir),
    log(line) {
      try {
        appendFileSync(serviceLogPath(dir), `[${new Date().toISOString()}] ${line}\n`)
      } catch {
        // Une trace non écrite ne doit jamais empêcher l'arrêt.
      }
    },
  }
}

/** Port configuré pour ce canal (`service set port`), sinon le port par défaut du canal. */
export function configuredPort(dir = daemonDir()): number | undefined {
  try {
    const value: unknown = JSON.parse(readFileSync(serviceConfigPath(dir), "utf-8"))
    if (!value || typeof value !== "object") return undefined
    const port = (value as { port?: unknown }).port
    return typeof port === "number" && Number.isFinite(port) && port > 0 ? port : undefined
  } catch {
    return undefined
  }
}

export function setConfiguredPort(port: number, dir = daemonDir()): void {
  mkdirSync(dir, { recursive: true })
  writeFileSync(serviceConfigPath(dir), JSON.stringify({ port }, null, 2), "utf-8")
}

export function channelPort(): number {
  return DevSource.root() ? DevSource.DEV_PORT : DevSource.DEFAULT_PORT
}

function urlOf(port: number): string {
  return `http://127.0.0.1:${port}`
}

/** Attend qu'un serveur réponde, sans jamais en engendrer un second. */
export async function waitReady(input: {
  port: number
  timeoutMs?: number
  deps?: Deps
}): Promise<ServiceStatus> {
  const d = input.deps ?? defaultDeps()
  const url = urlOf(input.port)
  const deadline = d.now() + (input.timeoutMs ?? BOOT_WAIT_MS)
  for (let attempt = 0; ; attempt++) {
    const version = await d.health(url)
    if (version !== undefined) {
      const holders = await d.holders(input.port)
      return { url, port: input.port, state: "served", healthy: true, version, pid: holders[0]?.pid ?? d.readRecord()?.pid }
    }
    if (d.now() >= deadline) {
      throw new Error(
        `Timed out after ${Math.round((input.timeoutMs ?? BOOT_WAIT_MS) / 1000)} s waiting for the service at ${url} — check ${d.logPath()}`,
      )
    }
    await d.sleep(pollDelay(attempt))
  }
}

/**
 * Démarre le service s'il ne répond pas encore.
 *
 * `attach` : le serveur répond, on ne touche à rien. `wait` : le port est tenu par notre image,
 * un autre lanceur boote — on attend. `refuse` : port étranger, on nomme. `spawn` : personne
 * n'écoute, on démarre sous verrou et on écrit l'état qui autorisera `stop`.
 */
export async function ensure(input: {
  port?: number
  listener?: readonly string[]
  timeoutMs?: number
  deps?: Deps
}): Promise<ServiceStatus> {
  const d = input.deps ?? defaultDeps()
  const port = input.port ?? configuredPort() ?? channelPort()
  const url = urlOf(port)
  const served = await d.health(url)
  if (served !== undefined) {
    const holders = await d.holders(port)
    return { url, port, state: "served", healthy: true, version: served, pid: holders[0]?.pid ?? d.readRecord()?.pid }
  }

  const holders = await d.holders(port)
  const plan = decideEnsure({
    reachable: false,
    holders: holders.map((holder) => ({ ...holder, own: isOwnServer(holder.image) })),
    port,
  })
  if (plan.kind === "refuse") throw new Error(plan.reason)
  if (plan.kind === "wait") return waitReady({ port, timeoutMs: input.timeoutMs, deps: d })

  return start({ port, listener: input.listener, timeoutMs: input.timeoutMs, deps: d })
}

function isOwnServer(image: string | undefined): boolean {
  if (!image) return false
  const name = image.toLowerCase()
  return name.includes("opencode") || name === "bun" || name === "bun.exe"
}

/** Démarre sous verrou, attend le boot, publie l'état. Un second lancement attend le premier. */
export async function start(input: {
  port?: number
  listener?: readonly string[]
  timeoutMs?: number
  deps?: Deps
}): Promise<ServiceStatus> {
  const d = input.deps ?? defaultDeps()
  const port = input.port ?? configuredPort() ?? channelPort()
  const url = urlOf(port)

  const served = await d.health(url)
  if (served !== undefined) return { url, port, state: "served", healthy: true, version: served }

  const lock = d.lock(port)
  let pid: number | undefined
  try {
    if (lock.acquired) pid = d.spawn(port, input.listener ?? [])
    else return waitReady({ port, timeoutMs: input.timeoutMs, deps: d })

    const status = await waitReady({ port, timeoutMs: input.timeoutMs, deps: d })
    const holders = await d.holders(port)
    const owner = holders[0]?.pid ?? pid
    if (owner !== undefined) {
      d.writeRecord({ pid: owner, port, url, startedAt: d.now(), ...(status.version ? { version: status.version } : {}) })
    }
    return { ...status, pid: owner }
  } finally {
    if (lock.acquired) lock.release()
  }
}

/** Arrêt explicite : refusé si le processus n'est pas celui que le service a démarré. */
export async function stop(input: { port?: number; deps?: Deps } = {}): Promise<
  { kind: "stopped"; pid: number } | { kind: "not-running" } | { kind: "refuse"; reason: string }
> {
  const d = input.deps ?? defaultDeps()
  const port = input.port ?? configuredPort() ?? channelPort()
  const record = d.readRecord()
  const holders = await d.holders(port)
  const plan = decideStop({ record, holder: holders[0], own: isOwnServer })

  if (plan.kind === "not-running") {
    if (record) d.clearRecord()
    return plan
  }
  if (plan.kind === "refuse") return plan

  d.log(`service stop requested: pid=${plan.pid} port=${port}`)
  d.kill(plan.pid, "SIGTERM")
  for (let attempt = 0; attempt < 100 && d.alive(plan.pid); attempt++) await d.sleep(pollDelay(attempt))
  if (d.alive(plan.pid)) {
    d.kill(plan.pid, "SIGKILL")
    for (let attempt = 0; attempt < 20 && d.alive(plan.pid); attempt++) await d.sleep(50)
  }
  d.clearRecord()
  return { kind: "stopped", pid: plan.pid }
}

export async function status(input: { port?: number; deps?: Deps } = {}): Promise<ServiceStatus> {
  const d = input.deps ?? defaultDeps()
  const port = input.port ?? configuredPort() ?? channelPort()
  const url = urlOf(port)
  const record = d.readRecord()
  const version = await d.health(url)
  if (version !== undefined) {
    const holders = await d.holders(port)
    return { url, port, state: "served", healthy: true, version, pid: holders[0]?.pid ?? record?.pid }
  }
  const holders = await d.holders(port)
  if (holders.length > 0) return { url, port, state: "booting", healthy: false, pid: holders[0]?.pid }
  return { url, port, state: "stopped", healthy: false }
}

export function tailLog(lines = 40, dir = daemonDir()): string {
  try {
    const content = readFileSync(serviceLogPath(dir), "utf-8").split(/\r?\n/)
    return content.slice(-lines).join("\n")
  } catch {
    return ""
  }
}

export * as Manager from "./manager"
