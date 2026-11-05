/**
 * La nature d'un fichier, d'après son extension — **la bibliothèque partagée**.
 *
 * Deux endroits doivent répondre à la même question : la pastille d'une pièce jointe dans le champ, et
 * chaque entrée du panneau `@`. Deux tables séparées divergeraient au premier ajout d'extension, et un
 * fichier se serait affiché « image » ici et « document » là (demande du 2026-11-04).
 *
 * Ce module ne connaît **aucune icône** : il nomme une nature. Le dessin vit dans `ui/icons.tsx`, qui
 * traduit une nature en tracé. La règle reste ainsi vérifiable sans DOM ni bibliothèque graphique.
 */
export type FileTone =
  | "image"
  | "code"
  | "sheet"
  | "archive"
  | "audio"
  | "video"
  | "document"
  | "file"

const BY_EXTENSION: Record<string, FileTone> = {}

/** Déclare d'un coup une nature et ses extensions — une seule ligne par famille, lisible d'un regard. */
function declare(tone: FileTone, extensions: readonly string[]) {
  for (const extension of extensions) BY_EXTENSION[extension] = tone
}

declare("image", ["png", "jpg", "jpeg", "gif", "webp", "avif", "svg", "bmp", "ico", "tif", "tiff", "heic"])
declare("code", [
  "ts", "tsx", "js", "jsx", "mjs", "cjs", "json", "jsonc", "css", "scss", "less", "html", "py",
  "rs", "go", "sh", "bash", "ps1", "yml", "yaml", "toml", "sql", "java", "kt", "c", "h", "cpp",
  "cs", "rb", "php", "lua", "swift", "ex", "exs", "xml", "vue", "svelte",
])
declare("sheet", ["csv", "tsv", "xls", "xlsx", "ods"])
declare("archive", ["zip", "rar", "7z", "tar", "gz", "tgz", "bz2", "xz"])
declare("audio", ["mp3", "wav", "ogg", "flac", "m4a", "aac"])
declare("video", ["mp4", "mov", "mkv", "webm", "avi"])
declare("document", ["md", "mdx", "txt", "pdf", "doc", "docx", "odt", "rtf", "ppt", "pptx", "epub"])

/** Extension en minuscules, sans le point. Un nom qui commence par un point est un fichier caché. */
export function fileExtension(name: string): string {
  const dot = name.lastIndexOf(".")
  if (dot <= 0 || dot === name.length - 1) return ""
  return name.slice(dot + 1).toLowerCase()
}

/** La nature d'un fichier — `document` par défaut pour un texte, `file` quand rien n'est reconnu. */
export function fileTone(name: string): FileTone {
  return BY_EXTENSION[fileExtension(name)] ?? "file"
}
