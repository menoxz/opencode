import { describe, expect, test } from "vitest"
import type { ChatState, StreamMessage } from "../../domain/stream"
import type { ThreadTurn } from "../../domain/thread"
import { anyRunning, isTypingTarget, jumpThread, nearBottomAt, orderedMessages, promptTexts } from "./runtime"

/**
 * Les deux règles du **côté vivant** du fil : le temps qui passe et le suivi du bas.
 *
 * Elles sont sorties du composant le 2026-11-08, ce qui les rend testables sans DOM monté. Ce qui est
 * verrouillé ici : l'horloge ne doit tourner que pendant une exécution (sinon elle re-projette le fil
 * une fois par seconde pour rien), et le suivi du bas doit avoir une marge — sans elle, un défilement
 * d'un pixel couperait la lecture.
 */
const step = (status: "pending" | "running" | "executed" | "failed"): StreamMessage =>
  ({ id: "m1", parts: [{ kind: "step", state: status, tool: "bash" }] }) as unknown as StreamMessage

const message = (...parts: unknown[]): StreamMessage =>
  ({ id: "m1", parts }) as unknown as StreamMessage

describe("anyRunning", () => {
  test("une etape en cours fait tourner l horloge", () => {
    expect(anyRunning([step("running")])).toBe(true)
  })

  test("une etape annoncee compte comme en cours", () => {
    // `pending` va durer : la retirer du décompte ferait clignoter l'horloge entre deux appels.
    expect(anyRunning([step("pending")])).toBe(true)
  })

  test("des etapes finies laissent l horloge au repos", () => {
    expect(anyRunning([step("executed"), step("failed")])).toBe(false)
  })

  test("un fil sans etape ne fait rien tourner", () => {
    expect(anyRunning([message({ kind: "text", text: "bonjour" })])).toBe(false)
    expect(anyRunning([])).toBe(false)
  })
})

describe("orderedMessages", () => {
  test("l ordre du serveur est respecte, un message manquant est saute", () => {
    const state = {
      order: ["b", "absent", "a"],
      messages: { a: { id: "a" }, b: { id: "b" } },
      connected: true,
    } as unknown as ChatState
    expect(orderedMessages(state).map((entry) => entry.id)).toEqual(["b", "a"])
  })
})

describe("nearBottomAt", () => {
  const body = (scrollHeight: number, scrollTop: number, clientHeight: number) =>
    ({ scrollHeight, scrollTop, clientHeight }) as unknown as HTMLElement

  test("au bas, on suit", () => {
    expect(nearBottomAt(body(1000, 800, 200))).toBe(true)
  })

  test("cinq lignes au-dessus du bas, on suit encore", () => {
    // Marge mesurée : 160 px, environ sept lignes et demie de 21 px.
    expect(nearBottomAt(body(1000, 700, 200))).toBe(true)
  })

  test("bien remonte, on ne suit plus : la lecture ne doit pas etre tiree vers le bas", () => {
    expect(nearBottomAt(body(1000, 300, 200))).toBe(false)
  })

  test("sans corps, on suit", () => {
    expect(nearBottomAt(undefined)).toBe(true)
  })
})

/**
 * La navigation clavier du fil (demande du 2026-11-08) : `↑` rappelle les prompts, `Home`/`End`
 * amènent au début ou à la fin de la session.
 *
 * Ce qui est verrouillé ici : la touche ne vole pas la frappe. C'est le seul défaut irréparable d'un
 * raccourci global — une fois qu'il prend `Home` dans le champ de saisie, on ne peut plus écrire.
 */
const turn = (role: "user" | "assistant", text: string): ThreadTurn =>
  ({ id: `${role}-${text}`, role, text, at: 0, streaming: false, entries: [] }) as unknown as ThreadTurn

describe("promptTexts", () => {
  test("ne garde que les prompts de l utilisateur, dans l ordre", () => {
    const texts = promptTexts([turn("user", "un"), turn("assistant", "réponse"), turn("user", "deux")])
    expect(texts).toEqual(["un", "deux"])
  })

  test("rogne les espaces et ecarte les tours sans texte", () => {
    expect(promptTexts([turn("user", "  bonjour  "), turn("user", "   ")])).toEqual(["bonjour"])
  })
})

describe("isTypingTarget", () => {
  const fake = (tagName: string, editable = false) =>
    ({ tagName, isContentEditable: editable }) as unknown as HTMLElement

  test("un champ de saisie garde ses touches", () => {
    expect(isTypingTarget(fake("INPUT"))).toBe(true)
    expect(isTypingTarget(fake("TEXTAREA"))).toBe(true)
    expect(isTypingTarget(fake("SELECT"))).toBe(true)
  })

  test("un conteneur editable compte comme un champ", () => {
    expect(isTypingTarget(fake("DIV", true))).toBe(true)
  })

  test("le fil lui-meme n est pas un champ", () => {
    expect(isTypingTarget(fake("DIV"))).toBe(false)
    expect(isTypingTarget(null)).toBe(false)
  })
})

describe("jumpThread", () => {
  const scroller = () => {
    const calls: Array<{ top: number }> = []
    const body = {
      scrollHeight: 12000,
      scrollTo: (options: { top: number }) => calls.push(options),
    } as unknown as HTMLElement
    return { body, calls }
  }

  test("Home va au debut", () => {
    const { body, calls } = scroller()
    jumpThread(body, "start")
    expect(calls).toEqual([{ top: 0 }])
  })

  test("End va au bas reel du contenu", () => {
    const { body, calls } = scroller()
    jumpThread(body, "end")
    expect(calls).toEqual([{ top: 12000 }])
  })

  test("sans corps, rien ne casse", () => {
    expect(() => jumpThread(undefined, "end")).not.toThrow()
  })
})
