import { getJSON } from "./client"

/**
 * Le contenu d'un dossier de travail — `GET /file?path=…`.
 *
 * `GET /folder` ne sert qu'à **choisir un dossier de travail** : il ne rend que des dossiers et ne dit
 * pas le type. Pour le déclencheur `@`, il faut l'inverse — savoir, pour chaque entrée, si c'est un
 * fichier ou un dossier, afin de l'afficher avec sa propre icône dans sa propre section (demande du
 * 2026-11-04). `File.list` le donne déjà : `{ name, path, absolute, type, ignored }`, mesuré le
 * 2026-11-04 (`GET /file?path=.` → 436 nœuds typés).
 *
 * `path` est **relatif au dossier de travail** et c'est cette forme que le serveur attend en retour :
 * on la garde telle quelle, sans recomposer, pour ne pas réintroduire le défaut de `/folder` (chemins
 * relatifs pris pour des absolus).
 */
export type FileNodeView = {
  name: string
  /** Chemin relatif au dossier de travail — ce qu'on renvoie au serveur pour lire le fichier. */
  path: string
  kind: "file" | "directory"
  /** Vrai si le fichier est ignoré par `.gitignore` : affiché, mais en retrait. */
  ignored: boolean
}

export async function listFileNodes(dir?: string, signal?: AbortSignal): Promise<FileNodeView[]> {
  const query = dir && dir.length > 0 ? `?path=${encodeURIComponent(dir)}` : ""
  const raw = await getJSON<unknown>(`/file${query}`, signal)
  if (!Array.isArray(raw)) return []

  const nodes: FileNodeView[] = []
  for (const entry of raw as Array<Record<string, unknown>>) {
    const name = typeof entry.name === "string" ? entry.name : ""
    const path = typeof entry.path === "string" ? entry.path : ""
    if (name.length === 0 || path.length === 0) continue
    nodes.push({
      name,
      path,
      kind: entry.type === "directory" ? "directory" : "file",
      ignored: entry.ignored === true,
    })
  }
  return nodes
}

/**
 * Extension d'un nom, en minuscules, sans le point — `photo.PNG` → `png`.
 *
 * Sert à choisir l'icône : un fichier n'a pas d'icône unique, un dossier si.
 */
export function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".")
  // Un nom qui commence par un point est un fichier caché (`.gitignore`), pas « une extension vide ».
  if (dot <= 0 || dot === name.length - 1) return ""
  return name.slice(dot + 1).toLowerCase()
}
