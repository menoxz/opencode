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

  test("l'archive est une route à part entière", () => {
    expect(parseRoute("#/archived")).toEqual({ name: "archived" })
    expect(parseRoute("/archived")).toEqual({ name: "archived" })
    expect(parseRoute("#/archived/")).toEqual({ name: "archived" })
    // Pas une session, pas un dossier nommé « archived » : c'est un écran, il a une adresse.
    expect(parseRoute("#/archived/x")).toEqual({ name: "home" })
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
    expect(formatRoute({ name: "archived" })).toBe("#/archived")
    expect(parseRoute(formatRoute({ name: "archived" }))).toEqual({ name: "archived" })
  })
})
