import { getJSON } from "./client"

/**
 * L'état du serveur — ce que la feuille « Server » montre, et rien de plus.
 *
 * Deux routes lues, aucune écrite : `/global/health` (vivant ? quelle version ?) et `/path` (où
 * travaille l'instance). C'est le contenu qui remplace la ligne de compte : il n'existe aucune
 * authentification dans ce build, donc afficher « local » comme un compte était une fiction.
 */

export type ServerInfo = {
  healthy: boolean
  version: string
  worktree: string
  directory: string
  state: string
}

export async function fetchServerInfo(signal?: AbortSignal): Promise<ServerInfo> {
  const [health, paths] = await Promise.all([
    getJSON<unknown>("/global/health", signal).catch(() => undefined),
    getJSON<unknown>("/path", signal).catch(() => undefined),
  ])

  const h = (typeof health === "object" && health !== null ? health : {}) as Record<string, unknown>
  const p = (typeof paths === "object" && paths !== null ? paths : {}) as Record<string, unknown>

  const text = (value: unknown): string => (typeof value === "string" ? value : "")

  return {
    healthy: h.healthy === true,
    version: text(h.version) || "unknown",
    worktree: text(p.worktree),
    directory: text(p.directory),
    state: text(p.state),
  }
}
