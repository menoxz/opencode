import { describe, expect, test } from "vitest"
import { formatDuration, lastIsAssistant, threadTurns } from "./thread"
import type { StreamMessage } from "./stream"

/**
 * La projection du fil, tenue par les cas qui ont un sens à l'écran : un tour sans étape, un tour qui
 * n'est qu'une exécution, une étape en cours (donc un tour « streaming »), et une durée lisible.
 */

const text = (id: string, value: string) => ({ kind: "text" as const, id, text: value })

const reasoning = (id: string, value: string, start?: number, end?: number) => ({
  kind: "reasoning" as const,
  id,
  text: value,
  startedAt: start,
  endedAt: end,
})

const step = (id: string, state: "pending" | "running" | "executed" | "failed", start = 1000, end?: number) => ({
  kind: "step" as const,
  id,
  callID: id,
  tool: "bash",
  state,
  title: "npm test",
  startedAt: start,
  endedAt: end,
})

const message = (id: string, role: "user" | "assistant", parts: StreamMessage["parts"], created = 0): StreamMessage => ({
  id,
  role,
  created,
  parts,
})

describe("threadTurns", () => {
  test("un message utilisateur devient un tour, sans étape", () => {
    const turns = threadTurns([message("m1", "user", [text("p1", "Bonjour")], 5)], 0)
    expect(turns).toHaveLength(1)
    expect(turns[0]).toMatchObject({
      id: "m1",
      role: "user",
      text: "Bonjour",
      // Un tour utilisateur porte aussi sa séquence : une entrée texte, et rien d'autre. Le rendu
      // passe par `text` (TurnUser), mais la projection reste uniforme.
      entries: [{ kind: "text", text: "Bonjour" }],
      at: 5,
      streaming: false,
    })
  })

  test("un tour sans texte mais avec une étape est conservé : une action a eu lieu", () => {
    const turns = threadTurns([message("m1", "assistant", [step("s1", "executed", 1000, 1400)])], 0)
    expect(turns).toHaveLength(1)
    expect(turns[0].text).toBe("")
    expect(turns[0].entries).toHaveLength(1)
    expect(turns[0].entries[0]).toMatchObject({ kind: "step", step: { elapsedMs: 400 } })
  })

  test("un tour sans texte ni étape disparaît : il n'informe de rien", () => {
    expect(threadTurns([message("m1", "assistant", [])], 0)).toEqual([])
  })

  test("une étape en cours rend le tour « streaming » et sa durée court jusqu'à `now`", () => {
    // `now` est passé : une projection qui lit l'horloge ne se teste pas.
    const turns = threadTurns([message("m1", "assistant", [step("s1", "running", 1000)])], 2500)
    expect(turns[0].streaming).toBe(true)
    expect(turns[0].entries[0]).toMatchObject({ kind: "step", step: { elapsedMs: 1500 } })
  })

  test("la séquence garde l'ordre du serveur, un raisonnement par appel", () => {
    // Le cœur de la distinction message / step (2026-11-08) : raisonnement, outil, raisonnement, texte.
    const turns = threadTurns(
      [
        message("m1", "assistant", [
          reasoning("r1", "je regarde"),
          step("s1", "executed", 1000, 1100),
          reasoning("r2", "je conclus"),
          text("p1", "Voilà."),
        ]),
      ],
      2000,
    )
    expect(turns[0].entries.map((entry) => entry.kind)).toEqual(["reasoning", "step", "reasoning", "text"])
  })

  test("les textes d'un même tour sont joints, sans perdre l'ordre", () => {
    const turns = threadTurns([message("m1", "assistant", [text("p1", "un"), text("p2", "deux")])], 0)
    expect(turns[0].text).toBe("un\n\ndeux")
  })

  test("un texte vide ou blanc ne produit pas de tour", () => {
    expect(threadTurns([message("m1", "assistant", [text("p1", "   ")])], 0)).toEqual([])
  })
})

describe("lastIsAssistant", () => {
  test("vrai seulement si le dernier tour est celui de l'assistant", () => {
    const user = threadTurns([message("m1", "user", [text("p1", "a")])], 0)
    const assistant = threadTurns([message("m2", "assistant", [text("p2", "b")])], 0)
    expect(lastIsAssistant(user)).toBe(false)
    expect(lastIsAssistant(assistant)).toBe(true)
    expect(lastIsAssistant([])).toBe(false)
  })
})

describe("formatDuration", () => {
  test("millisecondes courtes, secondes, minutes", () => {
    expect(formatDuration(undefined)).toBe("")
    // Sous la seconde, l'unité est la milliseconde : `0.0s` ne distinguait pas 4 ms de 40 ms.
    expect(formatDuration(0)).toBe("0ms")
    expect(formatDuration(40)).toBe("40ms")
    expect(formatDuration(400)).toBe("400ms")
    expect(formatDuration(999)).toBe("999ms")
    // La bascule se fait exactement à la seconde, pas avant.
    expect(formatDuration(1000)).toBe("1s")
    expect(formatDuration(12_000)).toBe("12s")
    expect(formatDuration(64_000)).toBe("1m 04s")
  })
})
