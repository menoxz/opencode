import { execFile } from "node:child_process"

/**
 * Lecture du titulaire d'un port d'écoute.
 *
 * Deux clients ne doivent jamais se disputer le port d'un serveur opencodev2 : le serveur détient les
 * sessions, et l'arrêter ferme le client qui y travaille. Ce module **lit seulement** qui écoute — il
 * n'envoie aucun signal. La décision (s'attacher, attendre, refuser, engendrer) est prise par
 * `server-startup.ts`, et elle n'arrête jamais personne.
 *
 * Mesuré le 2026-11-18 : `ensureServer` arrêtait le serveur dont la version différait de celle du
 * client. Lancer le binaire `opencodev2` a donc tué le serveur d'une session `opencodev2-dev` et
 * fermé sa TUI ; deux `serve` concurrents ont aussi échoué sur « Is port 4096 in use? ».
 */

/** Un titulaire de port : son PID et le nom d'image du processus (`undefined` si illisible). */
export type PortHolder = { pid: number; image?: string }

/**
 * Titulaires d'un port d'écoute, d'après la sortie de l'outil système. Fonction pure : les
 * échantillons de sortie réelle vivent dans les tests.
 */
export function parsePortOccupants(output: string, port: number): number[] {
  const pids = new Set<number>()
  for (const line of output.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed) continue
    // POSIX (`lsof -t`) : un identifiant par ligne.
    if (/^\d+$/.test(trimmed)) {
      pids.add(Number(trimmed))
      continue
    }
    // Windows (`netstat -ano`) : le port local et le PID sont les deux derniers colonnes utiles.
    const columns = trimmed.split(/\s+/)
    const local = columns[1]
    const pid = columns[columns.length - 1]
    // Etat avant le PID : seul un ecouteur est un titulaire. Une ligne TIME_WAIT (PID 0) reste
    // attachee au port apres l'arret du serveur ; la compter faisait refuser le redemarrage.
    const state = columns[columns.length - 2]
    if (!state || !/listen/i.test(state)) continue
    if (!local || !pid || !/^\d+$/.test(pid) || pid === "0") continue
    if (local !== `0.0.0.0:${port}` && local !== `127.0.0.1:${port}` && local !== `[::]:${port}`) continue
    pids.add(Number(pid))
  }
  return [...pids]
}

function run(command: string, args: string[]): Promise<string> {
  return new Promise((resolve) => {
    execFile(command, args, { windowsHide: true, timeout: 5000 }, (error, stdout) => {
      resolve(error && !stdout ? "" : stdout)
    })
  })
}

/** Interroge l'outil système de la plateforme : `netstat` sur Windows, `lsof` ailleurs. */
export async function portOccupants(port: number): Promise<number[]> {
  const output =
    process.platform === "win32"
      ? await run("netstat", ["-ano", "-p", "tcp"])
      : await run("lsof", ["-nP", `-iTCP:${port}`, "-sTCP:LISTEN", "-t"])
  return parsePortOccupants(output, port)
}

/**
 * Le nom d'image lu dans une sortie système (`tasklist` en CSV, `ps` en `comm`). En mode source le
 * serveur tourne sous `bun` : un contrôle figé sur `opencodev2` ne reconnaîtrait pas notre serveur.
 */
export function parseProcessImage(output: string): string | undefined {
  const first = output.split(/\r?\n/).find((line) => line.trim().length > 0)
  if (!first) return undefined
  const csv = first.match(/^"([^"]+)"/)
  if (csv) return csv[1]
  const plain = first.trim().split(/\s+/)[0]
  return plain && plain.length > 0 ? plain : undefined
}

export function isOwnServerImage(name: string | undefined): boolean {
  if (!name) return false
  const normalized = name.toLowerCase()
  return normalized.includes("opencode") || normalized === "bun" || normalized === "bun.exe"
}

export async function processImage(pid: number): Promise<string | undefined> {
  const output =
    process.platform === "win32"
      ? await run("tasklist", ["/FI", `PID eq ${pid}`, "/FO", "CSV", "/NH"])
      : await run("ps", ["-p", String(pid), "-o", "comm="])
  return parseProcessImage(output)
}

/**
 * Titulaires d'un port avec leur image. `imageOf` est injectable pour tester le classement sans
 * lancer de processus.
 */
export async function portHolders(
  port: number,
  imageOf: (pid: number) => Promise<string | undefined> = processImage,
): Promise<PortHolder[]> {
  const pids = await portOccupants(port)
  return Promise.all(pids.map(async (pid) => ({ pid, image: await imageOf(pid) })))
}

export * as ServerPort from "./server-port"
