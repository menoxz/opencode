/**
 * `opencodev2 ps` — ce qui tourne, sur quel port, et dans quel état.
 *
 * La commande est **en lecture seule** : elle n'arrête rien, ne prend aucun verrou et n'engendre
 * aucun serveur. C'est la contrepartie visible de la survie voulue du serveur détaché
 * (`cli/cmd/tui/attach.ts`) : puisque le serveur peut vivre sans client, il faut un moyen de le
 * nommer sans le tuer.
 *
 * Trois sources, jamais une déduction :
 * 1. `/global/health` — un serveur qui répond prouve qu'il sert (et sa version dit le canal) ;
 * 2. le titulaire du port (`netstat`/`lsof`, `server-port.ts`) — un programme étranger est nommé,
 *    pas classé « opencodev2 » ;
 * 3. le verrou `server.<port>.spawn.lock` — un lancement en cours, et son PID.
 *
 * Sortie : table lisible sur **stdout** (c'est une donnée, pas un journal : `ps | grep` doit
 * fonctionner), JSON stable avec `--json`. Aucune couleur, aucun glyphe décoratif.
 */
import * as fs from "node:fs"
import { cmd } from "./cmd"
import {
  candidatePorts,
  classifyServer,
  lockPorts,
  renderServers,
  statusPayload,
  type DaemonRow,
  type ServerLockView,
  type ServerProbe,
  type ServerRow,
} from "@/cli/process-status"
import { isStale, serverLockPath } from "@/cli/server-lock"
import { portHolders } from "@/cli/server-port"
import { daemonDir, isProcessRunning, readPidFile } from "@/daemon/paths"
import { isRecord } from "@/util/record"

const LOCK_FILE = /^server\.(\d+)\.spawn\.lock$/

/** Fichiers de verrou présents : la seule trace d'un serveur lancé sur un port non déclaré. */
function lockFiles(dir = daemonDir()): string[] {
  try {
    return fs.readdirSync(dir).filter((name) => LOCK_FILE.test(name))
  } catch {
    // Dossier absent = aucun lancement passé : ce n'est pas une erreur de statut.
    return []
  }
}

function readLock(port: number, now: number, dir = daemonDir()): ServerLockView | undefined {
  try {
    const raw: unknown = JSON.parse(fs.readFileSync(serverLockPath(port, dir), "utf-8"))
    if (!isRecord(raw)) return undefined
    const pid = raw["pid"]
    const at = raw["at"]
    if (typeof pid !== "number" || typeof at !== "number") return undefined
    const lock = { pid, at }
    return { ...lock, stale: isStale(lock, { now, dir }) }
  } catch {
    return undefined
  }
}

async function probeHealth(url: string, timeoutMs: number) {
  try {
    const response = await fetch(`${url}/global/health`, { signal: AbortSignal.timeout(timeoutMs) })
    if (!response.ok) return undefined
    const body: unknown = await response.json()
    if (!isRecord(body)) return undefined
    const version = body["version"]
    if (typeof version !== "string") return undefined
    return { healthy: body["healthy"] === true, version }
  } catch {
    // Port muet, refusé ou expiré : l'absence de réponse est l'observation, pas une panne de `ps`.
    return undefined
  }
}

function readDaemon(): DaemonRow {
  const pid = readPidFile(daemonDir())
  return { pid, running: pid !== null && isProcessRunning(pid) }
}

export const PsCommand = cmd({
  command: "ps",
  aliases: ["status"],
  describe: "show local opencodev2 servers, spawn locks and daemon (read-only)",
  builder: (yargs) =>
    yargs
      .option("json", {
        type: "boolean",
        default: false,
        describe: "print a stable JSON payload on stdout",
      })
      .option("port", {
        type: "number",
        array: true,
        describe: "additional port to inspect (repeatable)",
      })
      .option("timeout", {
        type: "number",
        default: 800,
        describe: "health probe timeout in milliseconds",
      }),
  handler: async (args) => {
    const now = Date.now()
    const timeout = Number.isFinite(args.timeout) && args.timeout >= 50 ? args.timeout : 800
    const declared = candidatePorts({
      explicit: args.port,
      envUrl: process.env.OPENCODE_SERVER_URL,
    })
    const studied = new Set(declared)
    for (const port of lockPorts(lockFiles())) studied.add(port)

    const ports = [...studied].sort((a, b) => a - b)
    const rows: ServerRow[] = await Promise.all(
      ports.map(async (port): Promise<ServerProbe> => {
        const [holders, health] = await Promise.all([
          portHolders(port),
          probeHealth(`http://127.0.0.1:${port}`, timeout),
        ])
        return { port, health, holder: holders[0], lock: readLock(port, now) }
      }),
    ).then((probes) => probes.map((probe) => classifyServer(probe, now)))

    const daemon = readDaemon()
    if (args.json) {
      process.stdout.write(JSON.stringify(statusPayload(rows, daemon, now), null, 2) + "\n")
      return
    }
    process.stdout.write(renderServers(rows, daemon) + "\n")
  },
})
