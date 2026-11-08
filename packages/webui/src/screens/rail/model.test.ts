import { describe, expect, test } from "vitest"
import {
  collapsedMeta,
  filterByRange,
  filterProjects,
  fold,
  formatAgo,
  initial,
  isCollapsed,
  moreLabel,
  rangeStart,
  sliceSessions,
  type ProjectGroup,
} from "./model"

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

  test("replié explicitement : prioritaire sur la règle de l'actif", () => {
    // Le défaut signalé le 2026-11-03 : un projet actif ne pouvait plus être replié d'un clic.
    expect(isCollapsed(project, "a", [], ["a"])).toBe(true)
  })

  test("replié explicitement l'emporte même s'il figure aussi dans les ouverts", () => {
    expect(isCollapsed(project, "a", ["a"], ["a"])).toBe(true)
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

  test("la session active reste visible même au-delà des trois", () => {
    // Le défaut mesuré : replier une liste faisait disparaître la session qu'on lisait.
    const slice = sliceSessions(big, false, "a-4")
    expect(slice.shown.map((entry) => entry.id)).toContain("a-4")
    expect(slice.shown).toHaveLength(4)
    expect(slice.hiddenCount).toBe(1)
  })

  test("une active déjà dans la tranche n'est pas dupliquée", () => {
    const slice = sliceSessions(big, false, "a-1")
    expect(slice.shown.filter((entry) => entry.id === "a-1")).toHaveLength(1)
    expect(slice.shown).toHaveLength(3)
  })

  test("déplié, l'active ne change rien au compte", () => {
    expect(sliceSessions(big, true, "a-4").shown).toHaveLength(5)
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

describe("collapsedMeta", () => {
  const now = 10_000_000
  const project: ProjectGroup = {
    id: "a",
    name: "Projet",
    sessions: [
      { id: "a-0", title: "récente", updatedAt: now - 2 * 3_600_000 },
      { id: "a-1", title: "ancienne", updatedAt: now - 30 * 86_400_000 },
    ],
  }

  test("l'âge de la session la plus récente, jamais un nombre", () => {
    expect(collapsedMeta(project, true, now)).toBe("2h")
  })

  test("rien quand le projet est ouvert : les sessions sont sous les yeux", () => {
    expect(collapsedMeta(project, false, now)).toBeUndefined()
  })

  test("aucun âge pour un projet vide", () => {
    expect(collapsedMeta(group("b", "Vide", []), true, now)).toBeUndefined()
  })
})

describe("moreLabel", () => {
  test("le résumé va dans les deux sens", () => {
    expect(moreLabel(22, false)).toBe("Show 22 more sessions")
    expect(moreLabel(22, true)).toBe("Show less")
  })

  test("accord au singulier", () => {
    expect(moreLabel(1, false)).toBe("Show 1 more session")
  })

  test("rien à annoncer quand tout est visible", () => {
    expect(moreLabel(0, false)).toBeUndefined()
    expect(moreLabel(-1, false)).toBeUndefined()
  })
})

describe("initial", () => {
  test("première lettre, en capitale", () => {
    expect(initial("local")).toBe("L")
    expect(initial("amevi")).toBe("A")
  })

  test("les espaces de tête sont ignorés", () => {
    expect(initial("  jean-luc")).toBe("J")
  })

  test("un compte vide donne un repère, pas une pastille vide", () => {
    expect(initial("")).toBe("?")
    expect(initial("   ")).toBe("?")
  })
})

/**
 * La fenêtre temporelle (demande du 2026-11-08). Ce qui est vérifié ici n'est pas l'arithmétique mais
 * les deux décisions qui se voient à l'écran : une session hors fenêtre disparaît, et un dossier qui
 * n'a plus aucune session **disparaît aussi** — sinon une ligne vide ferait croire à une base vide.
 */
describe("filterByRange", () => {
  const NOW = 1_700_000_000_000
  const DAY = 24 * 60 * 60 * 1000

  const group = (id: string, ages: number[]) => ({
    id,
    name: id,
    sessions: ages.map((age, index) => ({
      id: `${id}-${index}`,
      title: `s${index}`,
      updatedAt: NOW - age * DAY,
    })),
  })

  test("all time rend les groupes tels quels, sans copie", () => {
    const groups = [group("a", [1, 400])]
    expect(filterByRange(groups, "all", NOW)).toBe(groups)
  })

  test("la semaine écarte ce qui a plus de sept jours", () => {
    const result = filterByRange([group("a", [1, 5, 10])], "week", NOW)
    expect(result).toHaveLength(1)
    expect(result[0].sessions.map((session) => session.id)).toEqual(["a-0", "a-1"])
  })

  test("deux semaines garde le dixième jour, le mois l'écarte", () => {
    expect(filterByRange([group("a", [10])], "fortnight", NOW)).toHaveLength(1)
    expect(filterByRange([group("a", [40])], "month", NOW)).toHaveLength(0)
  })

  test("un dossier dont toutes les sessions sortent disparaît de la liste", () => {
    const result = filterByRange([group("a", [3]), group("b", [90])], "week", NOW)
    expect(result.map((entry) => entry.id)).toEqual(["a"])
  })

  test("la borne est inclusive : une session pile à la limite reste", () => {
    expect(filterByRange([group("a", [7])], "week", NOW)).toHaveLength(1)
  })

  test("rangeStart donne 0 pour all time", () => {
    expect(rangeStart("all", NOW)).toBe(0)
    expect(rangeStart("week", NOW)).toBe(NOW - 7 * DAY)
  })
})
