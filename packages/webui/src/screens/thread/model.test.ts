import { describe, expect, test } from "vitest"
import type { TurnEntry } from "../../domain/thread"
import { hasInternalWord, runningPreview, runningStep, threadCopy } from "./model"

/**
 * La copie du fil est une règle vérifiable : aucun mot du harnais ne doit atteindre l'écran. C'est le
 * même garde que celui de l'accueil, appliqué au fil — sans lui, un libellé interne revient au premier
 * remaniement.
 */
describe("threadCopy", () => {
  const copy = threadCopy()

  test("aucun libellé ne contient un mot interne", () => {
    const labels = [
      copy.send,
      copy.placeholder,
      copy.sending,
      copy.emptyTitle,
      copy.emptyBody,
      copy.back,
      copy.refresh,
      copy.steps(1),
      copy.steps(4),
    ]
    expect(labels.filter(hasInternalWord)).toEqual([])
  })

  test("le compte d'étapes s'accorde", () => {
    expect(copy.steps(1)).toBe("1 step")
    expect(copy.steps(3)).toBe("3 steps")
  })
})

describe("hasInternalWord", () => {
  test("mord sur un mot entier, pas sur un préfixe", () => {
    expect(hasInternalWord("the transport layer")).toBe(true)
    expect(hasInternalWord("particularité")).toBe(false)
  })
})

/**
 * La ligne de l'outil en cours (demande du 2026-11-08). Ce qui est vérifié ici n'est pas la mise en
 * forme mais la **règle de silence** : l'en-tête doit se taire dès qu'aucun outil ne tourne, et
 * n'annoncer que le dernier appel lancé quand il y en a plusieurs.
 */
describe("runningPreview", () => {
  const step = (
    state: "pending" | "running" | "executed" | "failed",
    tool = "bash",
    title = "npm test",
  ): TurnEntry => ({
    kind: "step",
    step: { kind: "step", id: `${tool}-${state}`, callID: `${tool}-${state}`, tool, state, title },
  })

  test("une étape en cours donne sa ligne, verbe puis objet", () => {
    expect(runningPreview([step("running")])).toBe("runs npm test")
  })

  test("une étape en attente compte aussi : l'outil est engagé", () => {
    expect(runningPreview([step("pending")])).toBe("runs npm test")
  })

  test("tout terminé : plus rien ne s'affiche", () => {
    expect(runningPreview([step("executed"), step("failed")])).toBeUndefined()
    expect(runningStep([step("executed")])).toBeUndefined()
  })

  test("le dernier appel lancé l'emporte sur un plus ancien encore en attente", () => {
    const entries = [step("running", "bash", "npm test"), step("running", "grep", "SessionPrompt")]
    expect(runningPreview(entries)).toContain("SessionPrompt")
  })

  test("une séquence sans étape ne dit rien", () => {
    const reasoning: TurnEntry = {
      kind: "reasoning",
      block: { id: "r1", text: "je réfléchis", streaming: false },
    }
    expect(runningPreview([reasoning])).toBeUndefined()
  })
})
