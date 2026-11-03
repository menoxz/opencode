import { describe, expect, test } from "vitest"
import { collapsedCount, filterProjects, fold, formatAgo, isCollapsed, sliceSessions, type ProjectGroup } from "./model"

/**
 * Le modèle de la sidebar. Rien de visuel ici : ce sont les règles de la conception, et elles se
 * testent sans DOM. C'est précisément pourquoi elles vivent dans `model.ts` (ADR-014).
 */
const group = (id: string, name: string, titles: string[]): ProjectGroup => ({
  id,
  name,
  sessions: titles.map((title, index) => ({ id: `${id}-${index}`, title, updatedAt: 1000 - index })),
})

describe("fold", () => {
  test("minimise et retire les diacritiques", () => {
    expect(fold("Dépenses")).toBe("depenses")
    expect(fold("État-Major")).toBe("etat-major")
  })
})

describe("filterProjects", () => {
  const groups = [group("a", "Dépenses", ["Rapport mars", "Notes"]), group("b", "Chantier", ["Devis"])]

  test("sans requête, rend tout", () => {
    expect(filterProjects(groups, "   ")).toHaveLength(2)
  })

  test("filtre les sessions, insensible aux accents", () => {
    const out = filterProjects(groups, "depenses")
    expect(out).toHaveLength(1)
    expect(out[0].id).toBe("a")
    expect(out[0].sessions).toHaveLength(2)
  })

  test("filtre sur le titre de session et garde son projet", () => {
    const out = filterProjects(groups, "devis")
    expect(out).toHaveLength(1)
    expect(out[0].id).toBe("b")
    expect(out[0].sessions.map((session) => session.title)).toEqual(["Devis"])
  })

  test("aucun résultat : liste vide, distincte du cas sans requête", () => {
    expect(filterProjects(groups, "zzz")).toEqual([])
  })
})

describe("isCollapsed", () => {
  const project = group("a", "Projet", ["x"])

  test("replié par défaut", () => {
    expect(isCollapsed(project, undefined, [])).toBe(true)
  })

  test("l'actif est ouvert (décision 3-A)", () => {
    expect(isCollapsed(project, "a", [])).toBe(false)
  })

  test("un projet ouvert manuellement le reste", () => {
    expect(isCollapsed(project, undefined, ["a"])).toBe(false)
  })
})

describe("sliceSessions", () => {
  const big = group("a", "Projet", ["1", "2", "3", "4", "5"])

  test("résume au-delà de trois sessions", () => {
    expect(sliceSessions(big, false)).toEqual({ shown: big.sessions.slice(0, 3), hiddenCount: 2 })
  })

  test("déplié, montre tout", () => {
    expect(sliceSessions(big, true).hiddenCount).toBe(0)
    expect(sliceSessions(big, true).shown).toHaveLength(5)
  })

  test("sous le seuil, aucun résumé", () => {
    expect(sliceSessions(group("b", "Petit", ["1", "2"]), false).hiddenCount).toBe(0)
  })
})

describe("formatAgo", () => {
  const now = 10_000_000
  test("unités courtes", () => {
    expect(formatAgo(now, now)).toBe("now")
    expect(formatAgo(now, now - 5 * 60_000)).toBe("5m")
    expect(formatAgo(now, now - 3 * 3_600_000)).toBe("3h")
    expect(formatAgo(now, now - 2 * 86_400_000)).toBe("2d")
    expect(formatAgo(now, now - 14 * 86_400_000)).toBe("2w")
  })
})

describe("collapsedCount", () => {
  const project = group("a", "Projet", ["1", "2"])

  test("compteur seulement quand replié", () => {
    expect(collapsedCount(project, true)).toBe("2")
    expect(collapsedCount(project, false)).toBeUndefined()
  })

  test("aucun compteur pour un projet vide", () => {
    expect(collapsedCount(group("b", "Vide", []), true)).toBeUndefined()
  })
})
