/**
 * Les pièces jointes d'un message — **la partie pure** : ce qui se décide sans navigateur.
 *
 * La forme envoyée est relevée dans le schéma du serveur, pas devinée :
 * `packages/opencode/src/session/message-v2.ts:5904-5910` —
 * `FilePart = { id, sessionID, messageID, type: "file", mime, filename?, url, source? }`.
 * Le corps de `POST /session/{id}/message` accepte l'union `Part` (OpenAPI, `session.prompt`), donc une
 * partie `file` est recevable à la frontière de l'API.
 *
 * Ce module ne touche ni `File`, ni `FileReader` : il reçoit un contenu déjà lu (`data:` URL) et rend
 * la partie. C'est ce qui permet de tester la construction d'un message **sans DOM**, et de garder la
 * lecture de fichier dans le composant, à un seul endroit.
 */

/** Ce qu'un message emporte comme fichier, côté interface : de quoi l'afficher et l'envoyer. */
export type Attachment = {
  /** Nom tel que l'utilisateur le voit (`notes.md`). */
  name: string
  /** Type MIME déduit du fichier ou du nom. */
  mime: string
  /** Taille en octets, pour refuser avant d'envoyer. */
  size: number
  /** `data:` URL : le contenu voyage avec le message, le serveur n'a pas besoin du disque. */
  url: string
}

/**
 * Plafond par pièce jointe : **8 Mio**.
 *
 * Ce n'est pas une limite du serveur (il n'en déclare pas) mais de la **mémoire de l'onglet** : un
 * `data:` URL est une copie en base64 du fichier, soit 4/3 de sa taille en chaîne, plus le message, plus
 * la relecture. À 8 Mio, un fichier occupe déjà ~11 Mo de chaîne ; au-delà, un envoi de trois fichiers
 * fait tomber l'onglet sur une machine modeste. La limite est donc affichée, pas subie : le fichier est
 * refusé au dépôt, avec son poids réel.
 */
export const MAX_ATTACHMENT_BYTES = 8 * 1024 * 1024

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(Math.round(bytes / (1024 * 1024)) * 10) / 10} MB`
}

/** L'extension sans le point, en minuscules — `README.MD` → `md`. */
export function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".")
  return dot <= 0 ? "" : name.slice(dot + 1).toLowerCase()
}

/**
 * Le type MIME d'un fichier.
 *
 * Le `File.type` du navigateur est **souvent vide** pour les extensions de code (`.ts`, `.md`, `.py`) :
 * s'y fier produirait des parties `mime: ""` que le serveur rendrait sans type. On retombe donc sur une
 * table d'extensions, puis sur `text/plain` — jamais sur une chaîne vide.
 */
export function mimeOf(name: string, declared?: string): string {
  if (declared && declared.trim().length > 0) return declared
  const extension = extensionOf(name)
  const known: Record<string, string> = {
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    gif: "image/gif",
    webp: "image/webp",
    svg: "image/svg+xml",
    pdf: "application/pdf",
    json: "application/json",
    csv: "text/csv",
    md: "text/markdown",
    txt: "text/plain",
    ts: "text/plain",
    tsx: "text/plain",
    js: "text/plain",
    py: "text/plain",
    rs: "text/plain",
    go: "text/plain",
    sh: "text/plain",
    css: "text/plain",
    html: "text/plain",
    yml: "text/plain",
    yaml: "text/plain",
  }
  return known[extension] ?? "text/plain"
}

export type FilePartPayload = {
  type: "file"
  mime: string
  filename: string
  url: string
}

/**
 * Les parties d'un message : le texte d'abord, les fichiers ensuite, **dans cet ordre**.
 *
 * L'ordre n'est pas cosmétique : le texte dit *ce qu'on veut*, et les fichiers sont ce sur quoi on le
 * veut. Un modèle qui reçoit les fichiers avant l'intention doit reconstituer la demande à partir de
 * pièces. Le texte vide est omis (un message qui n'est qu'une pièce jointe reste valide).
 */
export function messageParts(text: string, attachments: readonly Attachment[]): Array<{ type: "text"; text: string } | FilePartPayload> {
  const parts: Array<{ type: "text"; text: string } | FilePartPayload> = []
  const trimmed = text.trim()
  if (trimmed.length > 0) parts.push({ type: "text", text: trimmed })
  for (const attachment of attachments) {
    parts.push({ type: "file", mime: attachment.mime, filename: attachment.name, url: attachment.url })
  }
  return parts
}

/** Refuse avant l'envoi, avec la raison — un refus silencieux se lit comme un bug. */
export function rejectAttachment(file: { name: string; size: number }): string | undefined {
  if (file.size > MAX_ATTACHMENT_BYTES) {
    return `${file.name} is ${formatBytes(file.size)} — the limit is ${formatBytes(MAX_ATTACHMENT_BYTES)} per file`
  }
  if (file.size === 0) return `${file.name} is empty`
  return undefined
}

/** Déduplique par nom : glisser deux fois le même fichier ne doit pas produire deux pièces jointes. */
export function addAttachments(current: readonly Attachment[], added: readonly Attachment[]): Attachment[] {
  const seen = new Set(current.map((entry) => entry.name))
  return [...current, ...added.filter((entry) => !seen.has(entry.name) && seen.add(entry.name))]
}

/**
 * Le jeton qui représente une pièce jointe **dans le texte** : `[[photo.png]]`.
 *
 * La pièce jointe n'est pas un objet posé à côté du message, elle est **dans** le message : le jeton
 * occupe la place où l'on écrivait, il se déplace avec le texte et disparaît si on l'efface. C'est ce
 * qui fait qu'une image jointe ne décale plus rien autour d'elle (demande du 2026-11-04).
 *
 * Le double crochet est choisi contre `[nom](url)` : le rendu Markdown réserve déjà les crochets
 * simples aux liens, et un nom de fichier contenant `](` serait alors interprété comme un lien.
 */
export function attachmentToken(name: string): string {
  return `[[${name}]]`
}

/** Les fichiers encore cités dans le texte — un jeton effacé retire la pièce jointe de l'envoi. */
export function citedAttachments(text: string, attachments: readonly Attachment[]): Attachment[] {
  return attachments.filter((attachment) => text.includes(attachmentToken(attachment.name)))
}

/**
 * Insère les jetons **à la position du curseur** et rend le texte obtenu avec la nouvelle position.
 *
 * Un espace est ajouté de part et d'autre quand le jeton touche un mot : sans lui, `voir[[a.png]]ici`
 * ne serait pas découpable et la pastille collerait au texte. Le calcul est ici, pas dans le composant,
 * parce qu'il est pur — donc testable sans DOM.
 */
export function insertTokens(
  text: string,
  at: number,
  names: readonly string[],
): { text: string; cursor: number } {
  const tokens = names.map(attachmentToken).join(" ")
  const position = Math.max(0, Math.min(at, text.length))
  const before = text.slice(0, position)
  const after = text.slice(position)
  const glue = before.length > 0 && !/\s$/.test(before) ? " " : ""
  const tail = after.length > 0 && !/^\s/.test(after) ? " " : ""
  return { text: `${before}${glue}${tokens}${tail}${after}`, cursor: before.length + glue.length + tokens.length }
}
