import { describe, expect, test } from "vitest"
import { formatRoute, parseRoute } from "./route"

/**
 * Le routage. Les cas qui comptent sont les **déchets** : un fragment vide, un fragment tronqué, un
 * identifiant collé à la main. Un routeur qui rend un écran vide sur une URL incomplète se lit comme
 * une panne.
 */
describe("parseRoute", () => {
  test("sans fragment, l'accueil", () => {
    expect(parseRoute(undefined)).toEqual({ name: "home" })
    expect(parseRoute("")).toEqual({ name: "home" })
    expect(parseRoute("#")).toEqual({ name: "home" })
    expect(parseRoute("#/")).toEqual({ name: "home" })
  })

  test("une session", () => {
    expect(parseRoute("#/s/ses_abc123")).toEqual({ name: "thread", sessionId: "ses_abc123" })
    expect(parseRoute("/s/ses_abc123")).toEqual({ name: "thread", sessionId: "ses_abc123" })
  })

  test("un fragment inconnu retombe sur l'accueil, jamais sur du vide", () => {
    expect(parseRoute("#/nimporte")).toEqual({ name: "home" })
    expect(parseRoute("#/s/")).toEqual({ name: "home" })
    expect(parseRoute("#/s/a/b")).toEqual({ name: "home" })
  })

  test("les espaces autour sont ignorés", () => {
    expect(parseRoute("  #/s/ses_x  ")).toEqual({ name: "thread", sessionId: "ses_x" })
  })

  test("l'archive n'est pas une route : c'est une feuille, donc une URL inconnue", () => {
    // Décision du 2026-11-03 : l'archive ne prend pas la place du chat, elle s'ouvre par-dessus.
    expect(parseRoute("#/archived")).toEqual({ name: "home" })
  })
})

describe("formatRoute", () => {
  test("aller-retour stable", () => {
    expect(formatRoute({ name: "home" })).toBe("#/")
    expect(formatRoute({ name: "thread", sessionId: "ses_1" })).toBe("#/s/ses_1")
    expect(parseRoute(formatRoute({ name: "thread", sessionId: "ses_1" }))).toEqual({
      name: "thread",
      sessionId: "ses_1",
    })
  })
})
