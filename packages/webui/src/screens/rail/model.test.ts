import { describe, expect, test } from "vitest"
import {
  collapsedMeta,
  filterProjects,
  fold,
  formatAgo,
  initial,
  isCollapsed,
  moreLabel,
  pruneOutOfRange,
  rangeStart,
  sliceSessions,
  VISIBLE_SESSIONS,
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

/**
 * Le découpage « dix, puis read more ».
 *
 * Les cas testés sont ceux de la demande : 0, 1, 10, 11 et 50 sessions. Le point de vigilance est le
 * **compte** — il doit être le nombre exact de sessions encore cachées, jamais une constante, et il
 * doit porter sur le dossier entier alors que l'affichage au repos est borné par la fenêtre.
 */
describe("sliceSessions", () => {
  const many = (count: number): ProjectGroup => ({
    id: "a",
    name: "Projet",
    sessions: Array.from({ length: count }, (_, index) => ({ id: `a-${index}`, title: `s${index}`, updatedAt: 10_000 - index })),
  })

  test("le seuil est dix", () => {
    expect(VISIBLE_SESSIONS).toBe(10)
  })

  test("zéro session : rien à montrer, rien à révéler", () => {
    expect(sliceSessions(many(0), false)).toEqual({ shown: [], hiddenCount: 0 })
  })

  test("une session : montrée, aucun résumé", () => {
    const slice = sliceSessions(many(1), false)
    expect(slice.shown.map((entry) => entry.id)).toEqual(["a-0"])
    expect(slice.hiddenCount).toBe(0)
  })

  test("dix sessions : toutes montrées, aucun résumé", () => {
    const slice = sliceSessions(many(10), false)
    expect(slice.shown).toHaveLength(10)
    expect(slice.hiddenCount).toBe(0)
  })

  test("onze sessions : dix montrées, une cachée", () => {
    const slice = sliceSessions(many(11), false)
    expect(slice.shown).toHaveLength(10)
    expect(slice.shown[9].id).toBe("a-9")
    expect(slice.hiddenCount).toBe(1)
  })

  test("cinquante sessions : dix montrées, quarante cachées", () => {
    const slice = sliceSessions(many(50), false)
    expect(slice.shown).toHaveLength(VISIBLE_SESSIONS)
    expect(slice.shown[0].id).toBe("a-0")
    expect(slice.hiddenCount).toBe(40)
  })

  test("déplié, montre le dossier entier et ne cache plus rien (all time)", () => {
    expect(sliceSessions(many(50), true).shown).toHaveLength(50)
    expect(sliceSessions(many(50), true).hiddenCount).toBe(0)
  })

  test("la session active reste visible même au-delà des dix", () => {
    const slice = sliceSessions(many(50), false, "a-40")
    expect(slice.shown.map((entry) => entry.id)).toContain("a-40")
    expect(slice.shown).toHaveLength(11)
    expect(slice.hiddenCount).toBe(39)
  })

  test("une active déjà dans la tranche n'est pas dupliquée", () => {
    const slice = sliceSessions(many(50), false, "a-1")
    expect(slice.shown.filter((entry) => entry.id === "a-1")).toHaveLength(1)
    expect(slice.shown).toHaveLength(10)
  })

  test("la fenêtre borne l'affichage au repos, jamais le dépliage", () => {
    const now = 1_700_000_000_000
    const day = 24 * 60 * 60 * 1000
    const group: ProjectGroup = {
      id: "a",
      name: "Projet",
      sessions: [0, 5, 40].map((age, index) => ({ id: `a-${index}`, title: `s${index}`, updatedAt: now - age * day })),
    }

    const collapsed = sliceSessions(group, false, undefined, { range: "week", now })
    expect(collapsed.shown.map((entry) => entry.id)).toEqual(["a-0", "a-1"])
    // Le compte annoncé porte sur le dossier entier : la session de quarante jours reste à révéler.
    expect(collapsed.hiddenCount).toBe(1)

    const expanded = sliceSessions(group, true, undefined, { range: "week", now })
    expect(expanded.shown.map((entry) => entry.id)).toEqual(["a-0", "a-1", "a-2"])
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
  test("le compte restant est exact, sans plafond", () => {
    expect(moreLabel(11, 1, false)).toBe("read more (1)")
    expect(moreLabel(50, 40, false)).toBe("read more (40)")
  })

  test("dix sessions ou moins : aucune commande", () => {
    expect(moreLabel(10, 0, false)).toBeUndefined()
    expect(moreLabel(1, 0, false)).toBeUndefined()
    expect(moreLabel(0, 0, false)).toBeUndefined()
  })

  test("déplié, le retour existe tant que le dossier avait de quoi se déplier", () => {
    expect(moreLabel(11, 0, true)).toBe("show less")
    expect(moreLabel(10, 0, true)).toBeUndefined()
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
 * La fenêtre temporelle (demande du 2026-11-08, resserrée le 2026-11-10). Ce qui est vérifié ici n'est
 * pas l'arithmétique mais les deux décisions qui se voient à l'écran : un dossier sans session dans la
 * fenêtre disparaît, et **les sessions hors fenêtre d'un dossier gardé restent** — sans quoi
 * « read more » ne pourrait pas révéler le dossier entier, toutes époques confondues.
 */
describe("pruneOutOfRange", () => {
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
    expect(pruneOutOfRange(groups, "all", NOW)).toBe(groups)
  })

  test("un dossier dont toutes les sessions sortent disparaît de la liste", () => {
    const result = pruneOutOfRange([group("a", [3]), group("b", [90])], "week", NOW)
    expect(result.map((entry) => entry.id)).toEqual(["a"])
  })

  test("les sessions hors fenêtre d'un dossier gardé restent : le dépliage est all time", () => {
    const result = pruneOutOfRange([group("a", [1, 400])], "week", NOW)
    expect(result[0].sessions.map((session) => session.id)).toEqual(["a-0", "a-1"])
  })

  test("deux semaines garde le dixième jour, le mois l'écarte", () => {
    expect(pruneOutOfRange([group("a", [10])], "fortnight", NOW)).toHaveLength(1)
    expect(pruneOutOfRange([group("a", [40])], "month", NOW)).toHaveLength(0)
  })

  test("la borne est inclusive : une session pile à la limite garde son dossier", () => {
    expect(pruneOutOfRange([group("a", [7])], "week", NOW)).toHaveLength(1)
  })

  test("rangeStart donne 0 pour all time", () => {
    expect(rangeStart("all", NOW)).toBe(0)
    expect(rangeStart("week", NOW)).toBe(NOW - 7 * DAY)
  })
})
