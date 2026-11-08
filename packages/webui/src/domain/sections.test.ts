import { describe, expect, test } from "vitest"
import { sectionKey, sections } from "./sections"
import type { TurnEntry } from "./thread"

/**
 * La découpe d'un tour en **sections** (règle du 2026-11-08).
 *
 * Ce que ces tests protègent, et qui vient d'une erreur réelle : dans le flux du harnais, l'ordre d'un
 * tour est `reasoning → text → tool`. Le texte arrive donc **avant** l'exécution qu'il annonce. Découper
 * « au premier texte rencontré » séparait le raisonnement de son action. La règle est maintenant :
 *
 *  - un texte **suivi de travail** est un préambule, rendu *avant* le bloc ;
 *  - un texte **sans travail après lui** est une conclusion, rendue *après* ;
 *  - raisonnements et étapes ne se coupent jamais entre eux.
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

/** Les genres de sections, dans l'ordre rendu. */
const kinds = (entries: readonly TurnEntry[]): string[] => sections(entries).map((section) => section.kind)

describe("sections", () => {
  test("le texte qui annonce une action passe au-dessus du bloc, sans le couper", () => {
    // L'ordre réel du flux : réflexion, texte d'annonce, puis l'outil annoncé.
    const entries = [reasoning("r1"), text("je vais vérifier"), step("s1")]
    expect(kinds(entries)).toEqual(["text", "trace"])

    const [first, second] = sections(entries)
    expect(first).toMatchObject({ kind: "text", text: "je vais vérifier", at: 1 })
    // La trace garde la réflexion ET l'outil : le texte ne l'a pas coupée.
    expect(second.kind === "trace" && second.entries).toHaveLength(2)
  })

  test("le texte final reste apres le bloc : c'est la conclusion", () => {
    const entries = [reasoning("r1"), step("s1"), text("c'est fait")]
    expect(kinds(entries)).toEqual(["trace", "text"])
    expect(sections(entries)[1]).toMatchObject({ kind: "text", text: "c'est fait", at: 2 })
  })

  test("plusieurs textes avant une action restent dans l'ordre", () => {
    expect(kinds([text("un"), text("deux"), step("s1")])).toEqual(["text", "text", "trace"])
  })

  test("un texte entre deux outils annonce le second et laisse le bloc continu", () => {
    const entries = [step("s1"), text("ensuite je teste"), step("s2")]
    expect(kinds(entries)).toEqual(["text", "trace"])
    const trace = sections(entries)[1]
    expect(trace.kind === "trace" && trace.entries).toHaveLength(2)
  })

  test("les entrees de travail consecutives forment une seule trajectoire", () => {
    const entries = [reasoning("r1"), step("s1"), reasoning("r2"), step("s2")]
    expect(kinds(entries)).toEqual(["trace"])
    const trace = sections(entries)[0]
    expect(trace.kind === "trace" && trace.entries).toHaveLength(4)
  })

  test("un tour qui ne fait que reflechir donne une trajectoire", () => {
    expect(kinds([reasoning("r1")])).toEqual(["trace"])
  })

  test("un tour vide ne donne aucune section", () => {
    expect(sections([])).toEqual([])
  })

  test("un texte seul est une section, a sa position d'origine", () => {
    expect(sections([text("seul")])).toEqual([{ kind: "text", text: "seul", at: 0 }])
  })

  test("la cle d'une section est stable quand le texte grandit", () => {
    const before = sections([reasoning("r1"), text("a"), step("s1")])
    const after = sections([reasoning("r1"), text("a plus long"), step("s1")])
    expect(before.map(sectionKey)).toEqual(after.map(sectionKey))
  })

  test("la cle d'un texte suit sa position d'entree", () => {
    const preamble = sections([text("annonce"), step("s1")])
    const conclusion = sections([step("s1"), text("annonce")])
    expect(sectionKey(preamble[0], 0)).toBe("text:0")
    expect(sectionKey(conclusion[1], 1)).toBe("text:1")
  })
})
