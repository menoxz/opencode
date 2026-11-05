import type { IconName } from "./icons"
import { fileExtension, fileTone, type FileTone } from "../domain/glyph"

/**
 * Le tracé d'un fichier — **le seul endroit** qui décide quel dessin représente quoi.
 *
 * Lucide ne fournit pas une icône par extension (il n'existe ni `file-pdf`, ni `file-docx`, ni
 * `file-xlsx` : vérifié le 2026-11-05 sur les 130 tracés `file-*` installés). Ce qu'il fournit, c'est
 * une famille plus fine qu'« image / code / document » : accolades, coin de code, terminal, chiffres,
 * cadenas, police, graphique, réglages, engrenage. On descend donc jusqu'à l'extension réelle partout
 * où un tracé existe, et on retombe sur la nature (`fileIconName`) sinon.
 *
 * Conséquence assumée : `rapport.pdf` et `notes.docx` partagent `file-text`. Pour un dessin distinct par
 * format il faudrait une bibliothèque de marques (material-icon-theme, vscode-icons) — autre dépendance,
 * autre licence, autre poids ; ce n'est pas ce qui a été fait ici.
 */

/** Noms de fichiers sans extension significative : le dessin suit le rôle, pas le suffixe. */
const BY_NAME: Record<string, IconName> = {
  dockerfile: "file-cog",
  makefile: "file-cog",
  "package.json": "file-cog",
  "tsconfig.json": "file-cog",
  "biome.json": "file-cog",
  ".gitignore": "file-sliders",
  ".npmrc": "file-sliders",
  ".editorconfig": "file-sliders",
}

/** Extensions → tracé. Une ligne par famille, lisible d'un regard, et rien d'inventé : chaque tracé
 *  ci-dessous existe dans le jeu installé (vérifié par `Test-Path` sur `lucide-solid`). */
const BY_EXTENSION: Record<string, IconName> = {}
function declare(icon: IconName, extensions: readonly string[]) {
  for (const extension of extensions) BY_EXTENSION[extension] = icon
}

declare("file-braces", ["json", "jsonc", "json5", "geojson"])
declare("file-code", ["ts", "tsx", "js", "jsx", "mjs", "cjs", "vue", "svelte", "astro", "py", "rb", "php", "java", "kt", "swift", "go", "rs", "c", "h", "cpp", "hpp", "cs", "lua", "ex", "exs", "dart", "scala", "clj", "cljs", "hs", "lhs", "ml", "mli", "erl", "hrl", "jl", "r", "pl", "pm", "nim", "zig", "v", "tf", "hcl", "nix", "proto", "graphql", "gql", "prisma", "asm", "s", "vhd", "vhdl", "dsh"])
// Un BPMN n'est pas du code : c'est un **diagramme de flux**. `workflow` dit cela ; `file-code` dirait
// qu'on va lire des instructions, ce qui est faux et donne le mauvais réflexe.
declare("workflow", ["bpmn", "bpmn20", "drawio", "puml", "plantuml", "mmd", "vsdx"])
declare("database", ["sql", "db", "sqlite", "sqlite3", "mdb", "accdb", "psql", "dump"])
declare("file-axis-3d", ["obj", "fbx", "stl", "blend", "gltf", "glb", "3ds", "dae"])
declare("file-code-corner", ["css", "scss", "sass", "less", "styl", "html", "htm", "xml", "xsl", "plist"])
declare("file-terminal", ["sh", "bash", "zsh", "fish", "ps1", "psm1", "bat", "cmd"])
declare("file-sliders", ["yml", "yaml", "toml", "ini", "cfg", "conf", "env", "properties", "gitignore", "dockerignore", "npmrc", "editorconfig"])
declare("file-lock", ["lock", "pem", "key", "crt", "cer", "p12", "pfx", "asc", "gpg"])
declare("file-chart-line", ["csv", "tsv", "ndjson"])
declare("file-spreadsheet", ["xls", "xlsx", "ods", "numbers"])
declare("file-archive", ["zip", "rar", "7z", "tar", "gz", "tgz", "bz2", "xz", "zst"])
declare("file-audio", ["mp3", "wav", "ogg", "flac", "m4a", "aac", "opus", "wma"])
declare("file-video", ["mp4", "mov", "mkv", "webm", "avi", "m4v", "wmv", "flv"])
declare("file-image", ["png", "jpg", "jpeg", "gif", "webp", "avif", "svg", "bmp", "ico", "tif", "tiff", "heic", "psd"])
declare("file-type", ["ttf", "otf", "woff", "woff2", "eot"])
declare("file-digit", ["exe", "dll", "so", "dylib", "bin", "wasm", "o", "a", "class", "jar"])
declare("file-text", ["md", "mdx", "txt", "text", "log", "pdf", "doc", "docx", "odt", "rtf", "ppt", "pptx", "odp", "epub", "rss"])

/** Le tracé d'un nom de fichier : nom exact, puis extension, puis nature. */
export function iconForFile(name: string): IconName {
  const exact = BY_NAME[name.toLowerCase()]
  if (exact) return exact
  const byExtension = BY_EXTENSION[fileExtension(name)]
  if (byExtension) return byExtension
  return fileIconName(fileTone(name))
}

/**
 * Le tracé d'une **nature** — repli quand le nom ne dit rien (pas d'extension, extension inconnue).
 *
 * Séparé de `iconForFile` parce que les deux répondent à deux questions différentes : « quel fichier
 * est-ce ? » et « de quelle famille est-il ? ». Les confondre ferait perdre le détail par extension.
 */
export function fileIconName(tone: FileTone): IconName {
  switch (tone) {
    case "image":
      return "file-image"
    case "code":
      return "file-code"
    case "sheet":
      return "file-spreadsheet"
    case "archive":
      return "file-archive"
    case "audio":
      return "file-audio"
    case "video":
      return "file-video"
    case "document":
      return "file-text"
    default:
      return "file-text"
  }
}
