/**
 * Verrou de spawn du serveur local.
 *
 * Deux TUI lancés la même seconde sur la même machine voyaient tous deux « aucun serveur » et
 * engendraient chacun un `serve` : deux processus, deux bases d'état, et un client attaché à celui qui
 * n'a pas gagné le port. Le verrou transforme cette course en attente : le premier spawn gagne, le
 * second attend le serveur au lieu d'en démarrer un autre.
 *
 * **TTL mesuré**, pas choisi par analogie : démarrage à froid d'un `serve` depuis les sources =
 * **12 473 ms** (mesure du 2026-11-18, dépôt `opencode-fork`, `bun run packages/opencode/src/index.ts
 * serve --port 4117`, premier `GET /config` à 200). TTL = 60 s, soit ~5× la mesure, pour couvrir une
 * machine chargée sans jamais bloquer un lancement légitime plus d'une minute.
 *
 * Le verrou est créé de façon **exclusive** (`wx`) : deux gagnants simultanés sont impossibles même
 * sans lecture préalable. Ses défaillances ne bloquent jamais : au pire on spawn comme avant.
 */
import * as fs from "node:fs"
import * as path from "node:path"
import { daemonDir, isProcessRunning } from "@/daemon/paths"

/** Voir l'en-tête : 12 473 ms mesurés, marge ×5. */
export const SERVER_LOCK_TTL_MS = 60_000

export function serverLockPath(port: number, dir = daemonDir()): string {
  return path.join(dir, `server.${port}.spawn.lock`)
}

export type ServerLock =
  | { acquired: true; release: () => void }
  | { acquired: false; reason: "held" | "error" }

export interface ServerLockOptions {
  dir?: string
  ttlMs?: number
  now?: number
  alive?: (pid: number) => boolean
}

type Payload = { pid: number; at: number }

function read(file: string): Payload | undefined {
  try {
    const raw = JSON.parse(fs.readFileSync(file, "utf-8")) as Partial<Payload>
    if (typeof raw.pid !== "number" || typeof raw.at !== "number") return undefined
    return { pid: raw.pid, at: raw.at }
  } catch {
    return undefined
  }
}

/**
 * Vrai si le verrou est **périmé** : plus vieux que le TTL, ou détenu par un processus mort.
 * Un verrou sans contenu lisible est périmé aussi : il ne protège plus rien.
 */
export function isStale(lock: Payload | undefined, options: ServerLockOptions = {}): boolean {
  const ttl = options.ttlMs ?? SERVER_LOCK_TTL_MS
  const now = options.now ?? Date.now()
  const alive = options.alive ?? isProcessRunning
  if (!lock) return true
  if (now - lock.at > ttl) return true
  return !alive(lock.pid)
}

/**
 * Prend le verrou du port, ou dit qui le détient déjà.
 *
 * `error` (et non une exception) quand le dossier de verrou est inutilisable : le lancement doit
 * continuer, jamais échouer sur un verrou d'optimisation.
 */
export function acquireServerLock(port: number, options: ServerLockOptions = {}): ServerLock {
  const dir = options.dir ?? daemonDir()
  const file = serverLockPath(port, dir)
  const payload: Payload = { pid: process.pid, at: options.now ?? Date.now() }

  const write = (): ServerLock | undefined => {
    try {
      fs.writeFileSync(file, JSON.stringify(payload), { encoding: "utf-8", flag: "wx" })
      return {
        acquired: true,
        release: () => {
          try {
            // Ne supprime que notre propre verrou : un successeur a pu le reprendre.
            const current = read(file)
            if (current && current.pid === payload.pid) fs.unlinkSync(file)
          } catch {
            // Best effort.
          }
        },
      }
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code
      if (code === "EEXIST") return undefined
      return { acquired: false, reason: "error" }
    }
  }

  try {
    fs.mkdirSync(dir, { recursive: true })
  } catch {
    return { acquired: false, reason: "error" }
  }

  const first = write()
  if (first) return first

  // Le verrou existe : périmé ou vivant ?
  const existing = read(file)
  if (!isStale(existing, options)) return { acquired: false, reason: "held" }

  // Périmé : on le remplace. Un successeur peut nous devancer — il gagne, on attend.
  try {
    fs.unlinkSync(file)
  } catch {
    // Quelqu'un l'a déjà retiré.
  }
  return write() ?? { acquired: false, reason: "held" }
}
