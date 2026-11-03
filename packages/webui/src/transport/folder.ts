import { getJSON, TransportError } from "./client"

/**
 * Le parcours de dossiers — `GET /folder?path=…`.
 *
 * Forme relevée le 2026-11-03, et elle est piégeuse : le serveur rend
 * `{ path, parent, entries: [{ name, path }] }` où le `path` d'une entrée est **relatif** au dossier
 * courant (`_jspace`, `.git`), pas absolu. Bâtir une arborescence dessus sans recomposer donnerait
 * des chemins qui n'existent pas, et un parcours qui ne descend jamais. C'est pourquoi la
 * recomposition se fait ici, en une fonction testée.
 */

export type FolderEntry = { name: string; path: string }

export type FolderListing = {
  /** Chemin absolu du dossier listé. */
  path: string
  /** Chemin absolu du parent, absent à la racine. */
  parent?: string
  entries: FolderEntry[]
}

/** Vrai si le chemin est absolu : `C:/…`, `C:\…` ou `/…`. */
function isAbsolute(path: string): boolean {
  return /^[A-Za-z]:[\\/]/.test(path) || path.startsWith("/") || path.startsWith("\\\\")
}

/**
 * Recompose un chemin absolu. `joinPath("C:/jeanluc", "_jspace")` → `C:/jeanluc/_jspace`.
 *
 * Un chemin déjà absolu est rendu tel quel, séparateurs normalisés en `/` : le serveur accepte les
 * deux, mais l'affichage et la comparaison de portée n'ont besoin que d'une seule forme.
 */
export function joinPath(base: string, entry: string): string {
  const normalized = entry.replace(/\\/g, "/")
  if (isAbsolute(entry)) return normalized
  const root = base.replace(/\\/g, "/").replace(/\/+$/, "")
  return `${root}/${normalized.replace(/^\/+/, "")}`
}

/** Vrai si `path` est `root` ou se trouve dessous. Sert à filtrer le rail par dossier. */
export function isInside(path: string, root: string): boolean {
  const clean = (value: string) => value.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase()
  const target = clean(path)
  const base = clean(root)
  if (!base) return false
  return target === base || target.startsWith(`${base}/`)
}

export async function listFolders(path?: string, signal?: AbortSignal): Promise<FolderListing> {
  const query = path ? `?path=${encodeURIComponent(path)}` : ""
  const raw = await getJSON<unknown>(`/folder${query}`, signal)
  if (typeof raw !== "object" || raw === null) throw new TransportError("Malformed folder listing", "/folder")

  const value = raw as Record<string, unknown>
  const base = typeof value.path === "string" ? value.path : ""
  const entries = Array.isArray(value.entries) ? value.entries : []

  return {
    path: base,
    parent: typeof value.parent === "string" ? value.parent : undefined,
    entries: entries.flatMap((entry) => {
      if (typeof entry !== "object" || entry === null) return []
      const item = entry as Record<string, unknown>
      const name = typeof item.name === "string" ? item.name : ""
      const relative = typeof item.path === "string" ? item.path : name
      if (!name) return []
      return [{ name, path: joinPath(base, relative) }]
    }),
  }
}
