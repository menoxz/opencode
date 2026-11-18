import { afterEach, describe, expect, test } from "bun:test"
import * as fs from "node:fs"
import * as os from "node:os"
import * as path from "node:path"
import { acquireServerLock, isStale, serverLockPath, SERVER_LOCK_TTL_MS } from "../../src/cli/server-lock"

const dirs: string[] = []

function tempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "server-lock-"))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true })
})

describe("cli.server-lock", () => {
  test("le premier lancement prend le verrou, le second attend", () => {
    const dir = tempDir()
    const first = acquireServerLock(4096, { dir })
    expect(first.acquired).toBe(true)
    const second = acquireServerLock(4096, { dir })
    expect(second.acquired).toBe(false)
    if (!second.acquired) expect(second.reason).toBe("held")
  })

  test("libérer le verrou rend le port reprenable", () => {
    const dir = tempDir()
    const first = acquireServerLock(4096, { dir })
    expect(first.acquired).toBe(true)
    if (first.acquired) first.release()
    expect(acquireServerLock(4096, { dir }).acquired).toBe(true)
  })

  test("un verrou laissé par un processus mort est repris", () => {
    const dir = tempDir()
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(serverLockPath(4096, dir), JSON.stringify({ pid: 999_999, at: Date.now() }), "utf-8")
    expect(acquireServerLock(4096, { dir, alive: () => false }).acquired).toBe(true)
  })

  test("un verrou plus vieux que le TTL est repris même si le PID vit", () => {
    const dir = tempDir()
    fs.mkdirSync(dir, { recursive: true })
    const at = Date.now() - SERVER_LOCK_TTL_MS - 1_000
    fs.writeFileSync(serverLockPath(4096, dir), JSON.stringify({ pid: process.pid, at }), "utf-8")
    expect(acquireServerLock(4096, { dir, alive: () => true }).acquired).toBe(true)
  })

  test("un verrou frais détenu par un processus vivant est respecté", () => {
    const dir = tempDir()
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(serverLockPath(4096, dir), JSON.stringify({ pid: process.pid, at: Date.now() }), "utf-8")
    const lock = acquireServerLock(4096, { dir, alive: () => true })
    expect(lock.acquired).toBe(false)
    if (!lock.acquired) expect(lock.reason).toBe("held")
  })

  test("le verrou ne supprime que le sien", () => {
    const dir = tempDir()
    const first = acquireServerLock(4096, { dir })
    expect(first.acquired).toBe(true)
    // Un successeur prend la place (verrou périmé simulé par réécriture).
    fs.writeFileSync(serverLockPath(4096, dir), JSON.stringify({ pid: process.pid + 1, at: Date.now() }), "utf-8")
    if (first.acquired) first.release()
    expect(fs.existsSync(serverLockPath(4096, dir))).toBe(true)
  })

  test("un verrou illisible est traité comme périmé", () => {
    expect(isStale(undefined)).toBe(true)
    const dir = tempDir()
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(serverLockPath(4096, dir), "not json", "utf-8")
    expect(acquireServerLock(4096, { dir }).acquired).toBe(true)
  })

  test("un dossier de verrou inutilisable n'empêche pas de lancer", () => {
    // Un fichier là où il faudrait un dossier : mkdir échoue, le verrou se déclare en erreur.
    const dir = path.join(tempDir(), "file-not-dir")
    fs.writeFileSync(dir, "x", "utf-8")
    const lock = acquireServerLock(4096, { dir })
    expect(lock.acquired).toBe(false)
    if (!lock.acquired) expect(lock.reason).toBe("error")
  })

  test("le verrou est propre au port", () => {
    const dir = tempDir()
    expect(acquireServerLock(4096, { dir }).acquired).toBe(true)
    expect(acquireServerLock(4097, { dir }).acquired).toBe(true)
  })
})
