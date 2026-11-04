import { createSignal } from "solid-js"
import { addAttachments, mimeOf, rejectAttachment, type Attachment } from "../../domain/attachments"

/**
 * L'état des pièces jointes d'une saisie — **un seul endroit** qui touche aux fichiers.
 *
 * Extrait de `Composer.tsx` le 2026-11-04 : le composant dépassait 300 lignes, et lire un fichier n'est
 * pas dessiner un champ. Séparer les deux permet aussi d'écrire ici la seule règle qui compte sur des
 * fichiers refusés : **un refus se dit, et les autres fichiers du même dépôt passent quand même**.
 * Abandonner tout le lot parce qu'un fichier est trop lourd obligerait à recommencer le glisser-déposer.
 *
 * `FileReader` est le seul accès au DOM ; il est confiné à `readAsDataUrl`, pour que le reste de la
 * fonction se lise comme la politique qu'elle applique.
 */
export function createAttachments() {
  const [files, setFiles] = createSignal<Attachment[]>([])
  const [rejected, setRejected] = createSignal<string>()

  const read = async (list: FileList | File[]) => {
    setRejected()
    const accepted: Attachment[] = []
    for (const file of Array.from(list)) {
      const reason = rejectAttachment({ name: file.name, size: file.size })
      if (reason) {
        setRejected(reason)
        continue
      }
      accepted.push({ name: file.name, mime: mimeOf(file.name, file.type), size: file.size, url: await readAsDataUrl(file) })
    }
    if (accepted.length > 0) setFiles((current) => addAttachments(current, accepted))
  }

  const remove = (name: string) => setFiles((current) => current.filter((entry) => entry.name !== name))
  const clear = () => setFiles([])

  return { files, rejected, read, remove, clear }
}

/** Un fichier → `data:` URL. Seul endroit du module qui touche le DOM. */
function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error(`Could not read ${file.name}`))
    reader.readAsDataURL(file)
  })
}
