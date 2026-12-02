/**
 * Démarrage du service au login — entrée dans le dossier « Démarrage » de l'utilisateur.
 *
 * Pourquoi pas `schtasks /SC ONLOGON` : mesuré le 2026-12-02 sur cette machine, la création rend
 * « Accès refusé » sans élévation (politique locale), alors qu'un service utilisateur ne doit rien
 * exiger d'administrateur. Un `.cmd` dans `%APPDATA%\…\Startup` est per-utilisateur, visible,
 * supprimable et ne demande aucun privilège. `service uninstall` retire le fichier.
 *
 * Les décisions (chemin, contenu du script) sont pures et testées ; l'effet disque est injectable.
 */
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs"
import * as path from "node:path"

export const ENTRY_PREFIX = "opencodev2-service"

export function entryName(port: number): string {
  return `${ENTRY_PREFIX}-${port}.cmd`
}

/** Dossier « Démarrage » de l'utilisateur courant. */
export function startupDir(env: NodeJS.ProcessEnv = process.env): string {
  const appData = env.APPDATA ?? path.join(env.USERPROFILE ?? "C:\\", "AppData", "Roaming")
  return path.join(appData, "Microsoft", "Windows", "Start Menu", "Programs", "Startup")
}

export function entryPath(port: number, dir = startupDir()): string {
  return path.join(dir, entryName(port))
}

/** Le script laisse le service se détacher puis rend la main à l'explorateur. */
export function scriptBody(input: { exe: string; port: number }): string {
  return ["@echo off", `"${input.exe}" service start --port ${input.port}`].join("\r\n") + "\r\n"
}

export function supported(platform: NodeJS.Platform = process.platform): boolean {
  return platform === "win32"
}

/** Le binaire qui portera l'entrée : une installation déployée, jamais `bun` en mode source. */
export function isDeployedBinary(exe = process.execPath): boolean {
  return /(?:opencodev2|opencode)(?:\.exe)?$/i.test(exe)
}

export function decideInstall(input: { exe: string; platform?: NodeJS.Platform }): { ok: true } | { ok: false; reason: string } {
  if (!supported(input.platform)) {
    return { ok: false, reason: "Autostart is only implemented on Windows (Startup folder)." }
  }
  if (!isDeployedBinary(input.exe)) {
    return {
      ok: false,
      reason: `Refusing to schedule "${input.exe}": install the service from the deployed opencodev2 binary.`,
    }
  }
  return { ok: true }
}

export interface InstallResult {
  entry: string
  ok: boolean
  detail: string
}

export function install(input: {
  exe: string
  port: number
  dir?: string
  platform?: NodeJS.Platform
  write?: (file: string, body: string) => void
}): InstallResult {
  const decision = decideInstall({ exe: input.exe, platform: input.platform })
  if (!decision.ok) return { entry: entryPath(input.port, input.dir ?? startupDir()), ok: false, detail: decision.reason }
  const file = entryPath(input.port, input.dir ?? startupDir())
  const write = input.write ?? ((target: string, body: string) => {
    mkdirSync(path.dirname(target), { recursive: true })
    writeFileSync(target, body, "utf-8")
  })
  try {
    write(file, scriptBody({ exe: input.exe, port: input.port }))
    return { entry: file, ok: true, detail: "installed" }
  } catch (cause) {
    return { entry: file, ok: false, detail: cause instanceof Error ? cause.message : String(cause) }
  }
}

export function uninstall(input: { port: number; dir?: string; platform?: NodeJS.Platform; remove?: (file: string) => void }): InstallResult {
  if (!supported(input.platform)) return { entry: entryPath(input.port, input.dir), ok: false, detail: "Windows only." }
  const file = entryPath(input.port, input.dir ?? startupDir())
  const remove = input.remove ?? ((target: string) => rmSync(target, { force: true }))
  if (!existsSync(file) && !input.remove) return { entry: file, ok: false, detail: "no autostart entry" }
  try {
    remove(file)
    return { entry: file, ok: true, detail: "removed" }
  } catch (cause) {
    return { entry: file, ok: false, detail: cause instanceof Error ? cause.message : String(cause) }
  }
}

export function status(input: { port: number; dir?: string; exists?: (file: string) => boolean }): "installed" | "absent" {
  const file = entryPath(input.port, input.dir ?? startupDir())
  const exists = input.exists ?? existsSync
  return exists(file) ? "installed" : "absent"
}

export * as ServiceAutostart from "./autostart"
