import { describe, expect, test } from "vitest"
import type { TurnEntry } from "../../domain/thread"
import { hasInternalWord, runningPreview, runningStep, threadCopy, turnLabel } from "./model"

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

/**
 * Le **nom** d'un tour terminé (demande du 2026-11-08).
 *
 * La règle que ces tests tiennent : le nom est **dérivé** des étapes, donc il ne peut pas contredire
 * ce que la trace contient. Ce qui est vérifié n'est donc pas un style, c'est la fidélité — pas de
 * verbe qui n'a pas eu lieu, pas d'adjectif, et une cible qui est bien le dernier fichier écrit.
 */
describe("turnLabel", () => {
  const step = (tool: string, title = "", state: "executed" | "failed" = "executed"): TurnEntry => ({
    kind: "step",
    step: { kind: "step", id: `${tool}-${title}`, callID: `${tool}-${title}`, tool, state, title },
  })

  test("une séquence vide n'a pas de nom", () => {
    expect(turnLabel([])).toBeUndefined()
  })

  /**
   * Relevé du 2026-11-08 : un tour qui n'a fait que réfléchir n'affichait **aucun nom**, donc un
   * en-tête réduit à son icône. C'est un tour qui a exécuté quelque chose — un appel — et l'absence
   * de libellé se lisait comme un défaut de rendu.
   */
  test("un tour qui n'a fait que réfléchir s'appelle « thinks »", () => {
    const reasoning: TurnEntry = {
      kind: "reasoning",
      block: { id: "r1", text: "je réfléchis", streaming: false },
    }
    expect(turnLabel([reasoning])).toBe("thinks")
  })

  test("les verbes dominants sortent dans l'ordre de fréquence", () => {
    const entries = [step("read", "a.ts"), step("read", "b.ts"), step("edit", "c.ts")]
    expect(turnLabel(entries)).toBe("reads, edits — c.ts")
  })

  test("trois verbes au plus : au-delà, le nom deviendrait une liste", () => {
    const entries = [step("read", "a"), step("grep", "b"), step("bash", "ls"), step("skill", "s"), step("webfetch", "u")]
    const label = turnLabel(entries) ?? ""
    expect(label.split(",").length).toBeLessThanOrEqual(3)
  })

  test("la cible est le DERNIER fichier écrit, pas le premier", () => {
    const entries = [step("edit", "premier.ts"), step("edit", "dernier.ts")]
    expect(turnLabel(entries)).toBe("edits — dernier.ts")
  })

  /**
   * Mesuré avant correction : `runs, edits — packages\webui\src\screens\thread\threa…`. Un chemin
   * tronqué au milieu ne se lit pas d'un regard et prend la place du nom.
   */
  test("la cible est le nom du fichier, jamais son chemin", () => {
    expect(turnLabel([step("edit", "packages/webui/src/thread.css")])).toBe("edits — thread.css")
    expect(turnLabel([step("write", "packages\\webui\\src\\shell\\shell.css")])).toBe("writes — shell.css")
  })

  test("sans écriture, le nom porte la nature du travail ET l'objet du dernier outil", () => {
    // À égalité de fréquence, l'ordre d'apparition tranche : c'est l'ordre réel du travail.
    // Et l'objet du dernier outil est ajouté (demande du 2026-11-08) : « runs » seul ne distinguait pas
    // deux exécutions du même type — l'en-tête doit dire « runs Typecheck and test fold on arc stop ».
    expect(turnLabel([step("read", "a.ts"), step("grep", "SessionPrompt")])).toBe("reads, searches SessionPrompt")
  })

  test("un nom ne juge pas : aucun adjectif, aucun mot interne", () => {
    const entries = [step("bash", "npm test"), step("edit", "thread.css")]
    const label = turnLabel(entries) ?? ""
    expect(hasInternalWord(label)).toBe(false)
    // Les verbes sont des faits (« runs », « edits »), jamais une appréciation.
    for (const judged of ["clean", "properly", "failed", "success", "done"]) {
      expect(label.toLowerCase()).not.toContain(judged)
    }
  })

  test("une cible très longue est bornée", () => {
    const long = "a".repeat(120)
    const label = turnLabel([step("edit", long)]) ?? ""
    expect(label.endsWith("…")).toBe(true)
    expect(label.length).toBeLessThanOrEqual(60)
  })
})
