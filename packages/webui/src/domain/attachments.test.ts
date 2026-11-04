import { describe, expect, test } from "vitest"
import {
  MAX_ATTACHMENT_BYTES,
  addAttachments,
  extensionOf,
  formatBytes,
  messageParts,
  mimeOf,
  rejectAttachment,
  type Attachment,
} from "./attachments"

/**
 * Les pièces jointes, tenues par leur contrat : l'ordre des parties, le refus dit avant l'envoi, et le
 * type MIME qui ne tombe jamais sur une chaîne vide (le navigateur laisse `File.type` vide pour un
 * `.ts`, et une partie `mime: ""` revient sans type).
 */

const attachment = (name: string, size = 1024): Attachment => ({
  name,
  mime: mimeOf(name),
  size,
  url: `data:text/plain;base64,${"A".repeat(8)}`,
})

describe("messageParts", () => {
  test("le texte vient d'abord : il dit ce qu'on veut, les fichiers ce sur quoi on le veut", () => {
    const parts = messageParts("Lis ce fichier", [attachment("notes.md")])
    expect(parts).toHaveLength(2)
    expect(parts[0]).toEqual({ type: "text", text: "Lis ce fichier" })
    expect(parts[1]).toMatchObject({ type: "file", filename: "notes.md", mime: "text/markdown" })
  })

  test("un message qui n'est qu'une pièce jointe reste valide", () => {
    const parts = messageParts("   ", [attachment("capture.png")])
    expect(parts).toHaveLength(1)
    expect(parts[0].type).toBe("file")
  })

  test("un message vide sans fichier ne produit aucune partie", () => {
    expect(messageParts("   ", [])).toEqual([])
  })

  test("le texte est émondé : un message qui commence par deux retours n'en envoie pas", () => {
    expect(messageParts("\n\n  bonjour  \n", [])[0]).toEqual({ type: "text", text: "bonjour" })
  })
})

describe("mimeOf", () => {
  test("le type déclaré gagne quand il existe", () => {
    expect(mimeOf("x.bin", "application/x-custom")).toBe("application/x-custom")
  })

  test("le type déclaré vide retombe sur l'extension, jamais sur une chaîne vide", () => {
    expect(mimeOf("composer.tsx", "")).toBe("text/plain")
    expect(mimeOf("photo.png")).toBe("image/png")
    expect(mimeOf("notes.md")).toBe("text/markdown")
    expect(mimeOf("inconnu.zzz")).toBe("text/plain")
    expect(mimeOf("sansextension")).toBe("text/plain")
  })

  test("l'extension d'un nom caché ne devient pas le nom", () => {
    expect(extensionOf(".gitignore")).toBe("")
    expect(extensionOf("a.b.c")).toBe("c")
  })
})

describe("rejectAttachment", () => {
  test("un fichier au-delà du plafond est refusé, avec son poids réel dans le message", () => {
    const reason = rejectAttachment({ name: "gros.bin", size: MAX_ATTACHMENT_BYTES + 1 })
    expect(reason).toContain("gros.bin")
    expect(reason).toContain("8 MB")
  })

  test("un fichier vide est refusé : une pièce jointe sans contenu n'informe de rien", () => {
    expect(rejectAttachment({ name: "vide.txt", size: 0 })).toContain("empty")
  })

  test("un fichier acceptable n'a pas de raison", () => {
    expect(rejectAttachment({ name: "ok.md", size: 2048 })).toBeUndefined()
  })
})

describe("addAttachments", () => {
  test("le même fichier déposé deux fois ne produit qu'une puce", () => {
    const once = addAttachments([], [attachment("a.md")])
    const twice = addAttachments(once, [attachment("a.md"), attachment("b.md")])
    expect(twice.map((entry) => entry.name)).toEqual(["a.md", "b.md"])
  })
})

describe("formatBytes", () => {
  test("octets, kilo-octets, méga-octets", () => {
    expect(formatBytes(512)).toBe("512 B")
    expect(formatBytes(2048)).toBe("2 KB")
    expect(formatBytes(8 * 1024 * 1024)).toBe("8 MB")
  })
})
