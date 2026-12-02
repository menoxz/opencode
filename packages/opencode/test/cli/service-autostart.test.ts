import { describe, expect, test } from "bun:test"
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import * as path from "node:path"
import {
  decideInstall,
  entryName,
  entryPath,
  install,
  isDeployedBinary,
  scriptBody,
  startupDir,
  status,
  uninstall,
} from "../../src/service/autostart"

const tmp = () => mkdtempSync(path.join(tmpdir(), "autostart-"))

describe("service autostart", () => {
  test("nomme une entree par port, donc par canal", () => {
    expect(entryName(4096)).toBe("opencodev2-service-4096.cmd")
    expect(entryName(4097)).not.toBe(entryName(4096))
  })

  test("le dossier de demarrage suit APPDATA", () => {
    expect(startupDir({ APPDATA: "C:\\Users\\x\\AppData\\Roaming" })).toBe(
      "C:\\Users\\x\\AppData\\Roaming\\Microsoft\\Windows\\Start Menu\\Programs\\Startup",
    )
  })

  test("le script lance le service du binaire deploye, chemin quote", () => {
    const body = scriptBody({ exe: "C:\\Program Files\\opencodev2.exe", port: 4096 })
    expect(body).toContain('"C:\\Program Files\\opencodev2.exe" service start --port 4096')
    expect(body.startsWith("@echo off")).toBe(true)
  })

  test("refuse un binaire non deploye et une plateforme sans implementation", () => {
    expect(isDeployedBinary("C:\\x\\opencodev2.exe")).toBe(true)
    expect(isDeployedBinary("C:\\x\\bun.exe")).toBe(false)
    const bunDecision = decideInstall({ exe: "C:\\x\\bun.exe" })
    expect(bunDecision.ok).toBe(false)
    if (!bunDecision.ok) expect(bunDecision.reason).toContain("deployed")
    expect(decideInstall({ exe: "C:\\x\\opencodev2.exe", platform: "linux" }).ok).toBe(false)
  })

  test("installe un fichier reel, le voit, puis le retire", () => {
    const dir = tmp()
    const installed = install({ exe: "C:\\x\\opencodev2.exe", port: 4096, dir })
    expect(installed.ok).toBe(true)
    expect(status({ port: 4096, dir })).toBe("installed")
    expect(readFileSync(entryPath(4096, dir), "utf-8")).toContain("service start --port 4096")
    const removed = uninstall({ port: 4096, dir })
    expect(removed.ok).toBe(true)
    expect(status({ port: 4096, dir })).toBe("absent")
  })

  test("un refus n'ecrit rien", () => {
    const dir = tmp()
    const calls: string[] = []
    const result = install({
      exe: "C:\\x\\bun.exe",
      port: 4096,
      dir,
      write: (file) => calls.push(file),
    })
    expect(result.ok).toBe(false)
    expect(calls.length).toBe(0)
    expect(status({ port: 4096, dir })).toBe("absent")
  })

  test("un echec d'ecriture est rapporte, pas avale", () => {
    const result = install({
      exe: "C:\\x\\opencodev2.exe",
      port: 4096,
      dir: tmp(),
      write: () => {
        throw new Error("disk full")
      },
    })
    expect(result.ok).toBe(false)
    expect(result.detail).toContain("disk full")
  })
})
