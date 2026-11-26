/**
 * État des serveurs locaux — **modèle pur**, sans réseau, sans système, sans horloge implicite.
 *
 * Pourquoi ce module existe : un lancement `opencodev2` sans commande engendre un serveur **détaché**
 * (`cli/cmd/tui/attach.ts`), qui survit à la fermeture du client et qu'une invocation suivante
 * réutilise. Il y a donc, par canal, un serveur qui peut vivre sans client visible — et deux canaux
 * qui cohabitent (port 4096 du binaire installé, 4097 des sources, `dev/source.ts`). Sans une surface
 * qui nomme cet état, l'utilisateur ne peut pas distinguer « serveur qui sert », « serveur en boot »,
 * « programme étranger sur le port » et « verrou de spawn périmé ». Constaté le 2026-11-26 : trois
 * processus opencode/bun vivants, aucun moyen de dire lequel détenait quoi.
 *
 * Le module ne décide de **rien** : il classe des observations déjà faites par l'appelant
 * (`cli/cmd/ps.ts`). C'est ce qui le rend testable sans lancer un seul processus, et c'est la règle
 * de `server-port.ts` : lire, jamais agir.
 */
import { DevSource } from "@/dev/source"
import { SERVER_LOCK_TTL_MS } from "./server-lock"
import { isOwnServerImage } from "./server-port"

/** Canal d'un serveur : le binaire installé et les sources ne partagent jamais un port. */
export type Channel = "installed" | "source"

/**
 * États observables d'un port :
 * - `served` : un serveur répond à `/global/health` ;
 * - `booting` : le port est tenu par notre image, ou un lanceur tient le verrou, mais rien ne répond
 *   encore (démarrage à froid mesuré à 12 473 ms, `server-lock.ts`) ;
 * - `foreign` : le port est tenu par un programme qui n'est pas opencodev2 ;
 * - `free` : personne n'écoute.
 */
export type ServerState = "served" | "booting" | "foreign" | "free"

export interface ServerLockView {
  pid: number
  /** Horodatage d'écriture du verrou (ms epoch). */
  at: number
  /** Périmé : processus mort ou TTL dépassé (`isStale`, `server-lock.ts`). */
  stale: boolean
}

export interface ServerHolderView {
  pid: number
  image?: string
}

/** Ce que l'appelant a observé pour un port — aucune de ces valeurs n'est devinée ici. */
export interface ServerProbe {
  port: number
  health?: { healthy: boolean; version: string }
  holder?: ServerHolderView
  lock?: ServerLockView
}

export interface ServerRow {
  port: number
  state: ServerState
  channel?: Channel
  version?: string
  pid?: number
  image?: string
  lock?: { pid: number; ageMs: number; stale: boolean }
}

export interface DaemonRow {
  pid: number | null
  running: boolean
}

export interface StatusPayload {
  generatedAt: string
  daemon: DaemonRow
  servers: ServerRow[]
}

/**
 * Le canal se lit dans la version servie, pas dans le chemin du binaire : un serveur source répond
 * `version: "local"` (version figée au build, `script/build.ts`), un binaire répond son semver.
 * Mesuré le 2026-11-26 : 4096 → `2.4.75`, 4097 → `local`.
 */
export function channelOfVersion(version: string | undefined): Channel | undefined {
  if (!version) return undefined
  return version === "local" ? "source" : "installed"
}

function lockRow(lock: ServerLockView, now: number): { pid: number; ageMs: number; stale: boolean } {
  return { pid: lock.pid, ageMs: Math.max(0, now - lock.at), stale: lock.stale }
}

/**
 * Classe un port. L'ordre des règles est la décision, et il est volontaire :
 *
 * 1. une réponse `/global/health` prouve un serveur, même si la lecture du PID a échoué ;
 * 2. un verrou vivant prouve un lancement en cours, même sans écouteur encore (le boot précède
 *    `listen`) ;
 * 3. un port tenu par notre image sans réponse est un boot (ou un serveur bloqué) — jamais un
 *    « étranger », sinon on masquerait le cas le plus fréquent ;
 * 4. tout autre titulaire est étranger : on ne l'arrête pas, on le nomme ;
 * 5. sinon le port est libre.
 */
export function classifyServer(probe: ServerProbe, now = Date.now(), ttl = SERVER_LOCK_TTL_MS): ServerRow {
  const port = probe.port
  const lock = probe.lock
  // Le TTL est revérifié ici : un appelant qui construit un `lock` sans `isStale` ne doit pas obtenir
  // un « booting » éternel. Un verrou plus vieux que le TTL est périmé, même si son PID vit encore.
  const stale = lock ? lock.stale || now - lock.at > ttl : false
  const lockView = lock ? { ...lockRow(lock, now), stale } : undefined

  if (probe.health?.healthy) {
    return {
      port,
      state: "served",
      channel: channelOfVersion(probe.health.version),
      version: probe.health.version,
      pid: probe.holder?.pid ?? lock?.pid,
      image: probe.holder?.image,
      lock: lockView,
    }
  }

  if (lock && !stale) {
    return { port, state: "booting", pid: lock.pid, image: probe.holder?.image, lock: lockView }
  }

  if (probe.holder) {
    return {
      port,
      state: isOwnServerImage(probe.holder.image) ? "booting" : "foreign",
      pid: probe.holder.pid,
      image: probe.holder.image,
      lock: lockView,
    }
  }

  return { port, state: "free", lock: lockView }
}

/** Un port TCP valide. Les valeurs hors bornes sont écartées, jamais corrigées. */
function isPort(value: number): boolean {
  return Number.isInteger(value) && value > 0 && value <= 65535
}

/**
 * Ports à interroger : ceux demandés, celui de `OPENCODE_SERVER_URL`, puis les deux canaux connus.
 * L'ordre de priorité n'a pas d'effet (l'ensemble est trié), mais la déduplication est nécessaire :
 * `--port 4096` ne doit pas produire deux lignes.
 */
export function candidatePorts(input: {
  explicit?: readonly number[]
  envUrl?: string
  defaults?: readonly number[]
} = {}): number[] {
  const ports = new Set<number>()
  for (const port of input.explicit ?? []) if (isPort(port)) ports.add(port)
  if (input.envUrl) {
    try {
      const port = Number(new URL(input.envUrl).port)
      if (isPort(port)) ports.add(port)
    } catch {
      // Une URL d'environnement invalide n'est pas une erreur de `ps` : on l'ignore.
    }
  }
  for (const port of input.defaults ?? [DevSource.DEFAULT_PORT, DevSource.DEV_PORT]) {
    if (isPort(port)) ports.add(port)
  }
  return [...ports].sort((a, b) => a - b)
}

/**
 * Ports découverts dans les noms de verrous `server.<port>.spawn.lock` : c'est la seule trace d'un
 * lancement sur un port qui n'est ni le défaut ni celui de l'environnement (un `--port 4111` oublié).
 */
export function lockPorts(files: readonly string[]): number[] {
  const ports = new Set<number>()
  for (const file of files) {
    const match = /^server\.(\d+)\.spawn\.lock$/.exec(file)
    if (!match) continue
    const port = Number(match[1])
    if (isPort(port)) ports.add(port)
  }
  return [...ports].sort((a, b) => a - b)
}

function cell(value: string | number | undefined): string {
  if (value === undefined || value === "") return "-"
  return String(value)
}

function lockCell(lock: ServerRow["lock"]): string {
  if (!lock) return "-"
  return lock.stale ? `${lock.pid} (stale)` : String(lock.pid)
}

/**
 * Table lisible, sans couleur ni caractère Unicode décoratif : elle doit rester exacte dans un pipe,
 * une capture de test ou un terminal sans couleurs. Les états sont des mots, pas des glyphes — un
 * état qu'on ne peut pas lire à voix haute n'est pas un état.
 */
export function renderServers(rows: readonly ServerRow[], daemon: DaemonRow): string {
  const header = ["PORT", "STATE", "CHANNEL", "VERSION", "PID", "PROCESS", "LOCK"]
  const body = [...rows]
    .sort((a, b) => a.port - b.port)
    .map((row) => [
      String(row.port),
      row.state,
      cell(row.channel),
      cell(row.version),
      cell(row.pid),
      cell(row.image),
      lockCell(row.lock),
    ])
  const widths = header.map((title, index) => Math.max(title.length, ...body.map((line) => line[index].length)))
  const line = (cells: readonly string[]) =>
    cells
      .map((value, index) => (index === cells.length - 1 ? value : value.padEnd(widths[index])))
      .join("  ")
      .trimEnd()
  const daemonLine = daemon.running
    ? `daemon     running   pid ${daemon.pid}`
    : `daemon     stopped   ${daemon.pid === null ? "no pid file" : `pid ${daemon.pid} (stale)`}`
  return [line(header), ...body.map(line), "", daemonLine].join("\n")
}

/** Charge utile `--json` : un objet stable, sans champ `undefined` (arrondi par JSON.stringify). */
export function statusPayload(rows: readonly ServerRow[], daemon: DaemonRow, now = Date.now()): StatusPayload {
  return { generatedAt: new Date(now).toISOString(), daemon, servers: [...rows].sort((a, b) => a.port - b.port) }
}

export * as ProcessStatus from "./process-status"
