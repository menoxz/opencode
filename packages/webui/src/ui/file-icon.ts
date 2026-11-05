import type { IconName } from "./icons"
import type { FileTone } from "../domain/glyph"

/**
 * Le tracé d'une nature de fichier — **le seul endroit** qui traduit une nature en icône.
 *
 * `domain/glyph.ts` nomme la nature (`image`, `code`, `sheet`…), `ui/icons.tsx` possède les tracés.
 * Sans cette table, la pastille d'une pièce jointe et les listes du panneau `@` choisiraient chacune
 * leur dessin, et le même PDF apparaîtrait avec deux icônes différentes (demande du 2026-11-04).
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
    default:
      return "file-text"
  }
}
