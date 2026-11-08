import { describe, expect, test } from "vitest"
import { sectionKey, sections } from "./sections"
import type { TurnEntry } from "./thread"

/**
 * La découpe d'un tour en **sections** (demande du 2026-11-08).
 *
 * À l'écran, un tour rendait une trajectoire unique puis tous ses textes : un tour qui écrit, agit,
 * écrit, agit affichait donc les outils de la fin avant le texte du milieu. La règle ici est celle d'un
 * compte rendu — un texte clôt la trajectoire, la suivante en ouvre une nouvelle.
 */
const reasoning = (id: string): TurnEntry => ({
  kind: "reasoning",
  block: { id, text: `réflexion ${id}`, streaming: false },
})

const step = (id: string): TurnEntry => ({
  kind: "step",
  step: {
    kind: "step",
    id,
    callID: id,
    tool: "read",
    state: "executed",
    title: "a.ts",
    startedAt: 0,
    endedAt: 1,
  },
})

const text = (value: string): TurnEntry => ({ kind: "text", text: value })

describe("sections", () => {
  test("un texte clôt la trajectoire et en ouvre une autre ensuite", () => {
    const result = sections([reasoning("r1"), step("s1"), text("voilà"), step("s2")])
    expect(result.map((section) => section.kind)).toEqual(["trace", "text", "trace"])
    expect(result[0]).toMatchObject({ kind: "trace" })
    expect(result[1]).toMatchObject({ kind: "text", text: "voilà" })
  })

  test("les entrées consécutives restent une seule trajectoire", () => {
    const result = sections([reasoning("r1"), step("s1"), step("s2")])
    expect(result).toHaveLength(1)
    expect(result[0].kind === "trace" && result[0].entries).toHaveLength(3)
  })

  test("un tour qui ne fait que réfléchir donne une trajectoire", () => {
    const result = sections([reasoning("r1")])
    expect(result).toEqual([{ kind: "trace", entries: [reasoning("r1")] }])
  })

  test("un tour vide ne donne aucune section", () => {
    expect(sections([])).toEqual([])
  })

  test("la clé d'une section est stable entre deux projections", () => {
    const before = sections([reasoning("r1"), text("a"), step("s1")])
    const after = sections([reasoning("r1"), text("a plus long"), step("s1")])
    expect(before.map(sectionKey)).toEqual(after.map(sectionKey))
  })
})
