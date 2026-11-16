import { describe, expect, test } from "bun:test"
import { buildHandoff } from "@/cli/cmd/tui/util/handoff"

describe("buildHandoff", () => {
  test("produit un document autonome avec toutes les sections disponibles", () => {
    const text = buildHandoff({
      sourceID: "ses_abc",
      sourceTitle: "Suppression du plan gratuit",
      directory: "C:\\jeanluc\\boutikV2",
      goal: "retirer le plan gratuit de la page d'abonnement",
      lastUser: "continue",
      lastAssistant: "J'ai modifié la page, reste les tests.",
      tools: [{ tool: "bash", status: "completed", output: "ok" }],
      files: [{ file: "src/pages/abonnement.tsx", additions: 12, deletions: 3 }],
      todos: [{ content: "adapter les tests", status: "pending" }],
    })
    expect(text).toContain("# Reprise de session")
    expect(text).toContain("ses_abc")
    expect(text).toContain("## Objectif")
    expect(text).toContain("retirer le plan gratuit")
    expect(text).toContain("## Dernier état du travail")
    expect(text).toContain("src/pages/abonnement.tsx (+12/-3)")
    expect(text).toContain("- bash (terminé) — ok")
    expect(text).toContain("- [ ] adapter les tests")
    expect(text).toContain("## Consigne")
  })

  test("un outil jamais rendu est signalé comme interrompu, pas comme un succès", () => {
    const text = buildHandoff({
      sourceID: "ses_abc",
      tools: [{ tool: "web-browser_take_screenshot", status: "running" }],
    })
    expect(text).toContain("web-browser_take_screenshot (interrompu (jamais rendu))")
  })

  test("reste borné : le texte ne dépasse jamais la limite demandée", () => {
    const text = buildHandoff({
      sourceID: "ses_abc",
      lastAssistant: "x".repeat(50_000),
      lastUser: "y".repeat(50_000),
      limit: 2_000,
    })
    expect(text.length).toBeLessThanOrEqual(2_000 + 80)
    expect(text).toContain("reprise tronquée")
  })

  test("une entrée minimale ne casse rien", () => {
    const text = buildHandoff({ sourceID: "ses_min" })
    expect(text).toContain("# Reprise de session")
    expect(text).toContain("ses_min")
    expect(text).toContain("## Consigne")
  })
})
