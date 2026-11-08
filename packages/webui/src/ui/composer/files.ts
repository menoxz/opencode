import { addAttachments, mimeOf, rejectAttachment, type Attachment } from "../../domain/attachments"

/**
 * La lecture des fichiers déposés ou choisis — le seul accès `FileReader` du compositeur.
 *
 * Extrait de `Composer.tsx` le 2026-11-08 pour tenir le plafond de 250 lignes, et parce que c'est un
 * sujet à part : transformer une `File` en partie de message, avec un refus **motivé** quand le
 * fichier ne passe pas. Le composant, lui, ne décide plus rien du contenu.
 */

export type AttachmentSink = {
  /** Refus à montrer : un refus silencieux se lit comme un bug. */
  reject: (reason: string) => void
  /** Les pièces acceptées, déjà relues en `data:` URL. */
  accept: (accepted: readonly Attachment[]) => void
  /** Le champ insère les pastilles lui-même : lui seul connaît le curseur et le DOM. */
  insert?: (accepted: readonly Attachment[]) => void
}

export async function readAttachments(list: FileList | File[], sink: AttachmentSink): Promise<void> {
  sink.reject("")
  const accepted: Attachment[] = []
  for (const file of Array.from(list)) {
    const reason = rejectAttachment({ name: file.name, size: file.size })
    if (reason) {
      sink.reject(reason)
      continue
    }
    accepted.push({ name: file.name, mime: mimeOf(file.name, file.type), size: file.size, url: await dataUrl(file) })
  }
  if (accepted.length === 0) return
  sink.accept(accepted)
  sink.insert?.(accepted)
}

/** Un fichier en `data:` URL, pour que le serveur n'ait pas besoin du disque. */
export function dataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error(`Could not read ${file.name}`))
    reader.readAsDataURL(file)
  })
}

/** Regroupe les pièces acceptées avec celles déjà présentes, sans doublon de nom. */
export function mergeAttachments(current: readonly Attachment[], accepted: readonly Attachment[]): Attachment[] {
  return addAttachments(current, accepted)
}
