import { describe, expect, test } from "vitest"
import { messageParts } from "./attachments"

/**
 * La **file** et le **steer** sont le même POST, à un booléen près.
 *
 * Relevé dans le serveur (2026-11-08) : le run lit `part.metadata.steer === true` sur les parties texte
 * des messages utilisateur plus récents que son ancre (`session/prompt.ts:2781`), et le schéma
 * `TextPartInput` accepte `metadata` (OpenAPI local, `additionalProperties: false` mais
 * `metadata: {type: "object"}` autorisé). Sans ce drapeau, la même requête est une invite **mise en
 * file** : `PromptQueue` la parque et la sert au tour suivant.
 *
 * Ce que ces tests empêchent : envoyer le drapeau par défaut (tout deviendrait un steer et couperait
 * les tours) ou l'envoyer sur une partie fichier (il serait ignoré en silence).
 */
describe("messageParts — steer", () => {
  test("sans steer, la partie texte ne porte aucun metadata", () => {
    expect(messageParts("bonjour", [])).toEqual([{ type: "text", text: "bonjour" }])
  })

  test("avec steer, le drapeau est sur la partie texte", () => {
    expect(messageParts("arrête, prends l'autre piste", [], { steer: true })).toEqual([
      { type: "text", text: "arrête, prends l'autre piste", metadata: { steer: true } },
    ])
  })

  test("un fichier joint ne porte jamais le drapeau", () => {
    const parts = messageParts(
      "regarde ça",
      [{ name: "a.png", mime: "image/png", size: 12, url: "data:image/png;base64,AA" }],
      { steer: true },
    )
    expect(parts[0]).toEqual({ type: "text", text: "regarde ça", metadata: { steer: true } })
    expect(parts[1]).toEqual({ type: "file", mime: "image/png", filename: "a.png", url: "data:image/png;base64,AA" })
  })

  test("un texte vide n'invente pas de partie texte streaked", () => {
    expect(messageParts("   ", [], { steer: true })).toEqual([])
  })
})
