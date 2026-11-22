import { createComponent } from "solid-js"
import { render } from "solid-js/web"
import { describe, expect, test } from "vitest"
import type { StepView, ThreadTurn, TurnEntry } from "../../domain/thread"
import { activeLive, isLive, liveKey, stepDuration } from "./liveness"
import { TraceList } from "./parts/TraceList"

/**
 * L7 — la vivacité bornée, sans DOM (ADR-017 §H L7).
 *
 * Ce que ces tests tiennent et que le rendu ne peut pas tenir seul : **les règles**. Un test jsdom dit
 * qu'un écran donné a monté un spinner ; il ne dit pas qu'aucun autre choix n'était possible. Ici, on
 * énumère les combinaisons et on vérifie la sélection — y compris celle qui n'a pas eu lieu.
 */

const stepView = (over: Partial<StepView> & { id: string; state: StepView["state"] }): StepView => ({
  kind: "step",
  callID: over.id,
  tool: "bash",
  title: "npm test",
  ...over,
})

const turn = (id: string, entries: TurnEntry[]): ThreadTurn => ({
  id,
  role: "assistant",
  text: "",
  entries,
  at: 0,
  done: false,
  streaming: true,
})

const stepEntry = (step: StepView): TurnEntry => ({ kind: "step", step })

const reasoningEntry = (id: string, streaming: boolean): TurnEntry => ({
  kind: "reasoning",
  block: { id, text: "je réfléchis", streaming },
})

describe("isLive", () => {
  test("seuls busy et retry travaillent", () => {
    expect(isLive("busy")).toBe(true)
    expect(isLive("retry")).toBe(true)
    expect(isLive("idle")).toBe(false)
    expect(isLive(undefined)).toBe(false)
  })
})

describe("activeLive — l'en-tête choisit un indicateur", () => {
  test("au repos, aucun indicateur, même si une étape est restée running", () => {
    const turns = [turn("t1", [stepEntry(stepView({ id: "a", state: "running" }))])]
    expect(activeLive(turns, "idle")).toBeUndefined()
    expect(activeLive(turns, undefined)).toBeUndefined()
  })

  test("deux étapes en cours : l'en-tête retient la dernière", () => {
    const turns = [
      turn("t1", [
        stepEntry(stepView({ id: "a", state: "running" })),
        stepEntry(stepView({ id: "b", state: "running" })),
      ]),
    ]
    // C'est le **libellé d'en-tête** qui est unique, pas l'animation des lignes : depuis `D-0009` M3,
    // deux pas en cours portent chacun le leur (voir le bloc « indicateur par pas » plus bas).
    expect(activeLive(turns, "busy")).toEqual({ kind: "step", id: "b" })
  })

  test("le dernier step est cherché dans tous les tours, pas seulement dans le premier", () => {
    const turns = [
      turn("t1", [stepEntry(stepView({ id: "a", state: "running" }))]),
      turn("t2", [stepEntry(stepView({ id: "b", state: "pending" }))]),
    ]
    expect(activeLive(turns, "busy")).toEqual({ kind: "step", id: "b" })
  })

  test("un raisonnement seul en cours porte l'indicateur", () => {
    const turns = [turn("t1", [reasoningEntry("r1", true)])]
    expect(activeLive(turns, "busy")).toEqual({ kind: "reasoning", id: "r1" })
  })

  test("étape et raisonnement ensemble : l'étape, jamais les deux", () => {
    const turns = [turn("t1", [reasoningEntry("r1", true), stepEntry(stepView({ id: "a", state: "running" }))])]
    const live = activeLive(turns, "busy")
    expect(live).toEqual({ kind: "step", id: "a" })
    expect(live?.kind).not.toBe("reasoning")
  })

  test("un raisonnement terminé ne porte rien", () => {
    const turns = [turn("t1", [reasoningEntry("r1", false)])]
    expect(activeLive(turns, "busy")).toBeUndefined()
  })

  test("retry travaille autant que busy", () => {
    const turns = [turn("t1", [stepEntry(stepView({ id: "a", state: "running" }))])]
    expect(activeLive(turns, "retry")).toEqual({ kind: "step", id: "a" })
  })

  test("une partie sans identifiant n'est jamais sélectionnée", () => {
    const turns = [turn("t1", [stepEntry(stepView({ id: "", state: "running" }))])]
    expect(activeLive(turns, "busy")).toBeUndefined()
  })
})

/**
 * `D-0009` M3 — le contrat est **par pas**, plus par session.
 *
 * Le défaut mesuré : `StepLine` comparait `liveId` à sa propre clé, donc deux outils lancés ensemble
 * n'affichaient qu'une animation — le second semblait immobile alors qu'il travaillait. Les deux lignes
 * sont montées avec une **seule** clé partagée, exactement la condition qui produisait le défaut : un
 * retour de la comparaison ferait compter 1 au lieu de 2.
 */
const renderSteps = (liveId?: string): number => {
  const root = document.createElement("div")
  document.body.appendChild(root)
  const entries: TurnEntry[] = [
    stepEntry(stepView({ id: "a", state: "running" })),
    stepEntry(stepView({ id: "b", state: "running" })),
  ]
  const dispose = render(() => createComponent(TraceList, { entries, liveId }), root)
  const count = root.querySelectorAll(".step-live").length
  dispose()
  root.remove()
  return count
}

describe("indicateur par pas — chaque pas en cours porte le sien (D-0009 M3)", () => {
  test("deux pas running et une session vivante : deux .step-live", () => {
    expect(renderSteps("step:b")).toBe(2)
    // Montage isolé (aucune session) : l'état du pas suffit à décider.
    expect(renderSteps(undefined)).toBe(2)
  })

  test("session au repos : le pas resté running garde son indicateur (D-0015)", () => {
    // D-0015 : ce test affirmait `0` — la vivacité de session effaçait l'animation d'un pas qui se dit
    // encore `running`. `StepLine` ne lit plus `liveId` ; la règle de sélection (`activeLive`) reste,
    // elle, pour l'en-tête.
    expect(renderSteps("")).toBe(2)
  })
})

describe("liveKey", () => {
  test("la clé distingue les deux familles et rend une chaîne vide pour rien", () => {
    expect(liveKey({ kind: "step", id: "a" })).toBe("step:a")
    expect(liveKey({ kind: "reasoning", id: "a" })).toBe("reasoning:a")
    // Une chaîne définie mais qui ne peut égaler aucune clé réelle : c'est le « aucun indicateur ».
    expect("").not.toBe(liveKey({ kind: "step", id: "" }))
  })
})

describe("stepDuration", () => {
  test("une étape bornée donne la différence, à zéro compris", () => {
    expect(stepDuration(stepView({ id: "a", state: "executed", startedAt: 1000, endedAt: 1600 }))).toBe(600)
    expect(stepDuration(stepView({ id: "b", state: "executed", startedAt: 1000, endedAt: 1000 }))).toBe(0)
  })

  test("une étape en cours se date avec l'heure reçue, pas avec la projection figée", () => {
    const running = stepView({ id: "a", state: "running", startedAt: 1000, elapsedMs: 1200 })
    expect(stepDuration(running, 2200)).toBe(1200)
    expect(stepDuration(running, 5000)).toBe(4000)
  })

  test("sans borne ni début, aucune durée — et jamais 0", () => {
    expect(stepDuration(stepView({ id: "a", state: "running" }))).toBeUndefined()
    expect(stepDuration(stepView({ id: "b", state: "running" }), 5000)).toBeUndefined()
  })

  test("zéro sans borne de fin n'est pas une durée", () => {
    // L'étape vient de démarrer : `elapsedMs` vaut 0 parce que rien ne s'est encore écoulé, pas parce
    // qu'elle a duré zéro. Afficher `0s` serait une mesure inventée.
    expect(stepDuration(stepView({ id: "a", state: "running", startedAt: 1000, elapsedMs: 0 }))).toBeUndefined()
    expect(stepDuration(stepView({ id: "a", state: "running", startedAt: 1000 }), 1000)).toBeUndefined()
  })

  test("une étape en attente garde la mesure de la projection", () => {
    expect(stepDuration(stepView({ id: "a", state: "pending", elapsedMs: 1200 }))).toBe(1200)
    expect(stepDuration(stepView({ id: "a", state: "pending", elapsedMs: 0 }))).toBeUndefined()
  })
})
