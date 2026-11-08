import { describe, expect, test } from "vitest"
import { createSignal } from "solid-js"
import { render } from "solid-js/web"
import type { ThreadTurn } from "../../domain/thread"
import { ReasoningLine } from "./parts/ReasoningLine"
import { Turn } from "./parts/Turn"
import { TurnText } from "./parts/TurnText"

/**
 * Le **rendu en direct** (demande du 2026-11-08) : ce que l'écran doit montrer pendant qu'une session
 * travaille, vérifié sans navigateur.
 *
 * Trois règles, trois tests, et chacune correspond à un défaut constaté à l'écran :
 *  1. le raisonnement s'ouvre et s'anime pendant l'appel — sinon son texte, qui arrive en direct,
 *     restait caché derrière un clic et l'en-tête ne disait que `thinking` ;
 *  2. la trajectoire ne se referme **pas** à la fin d'un tour, seulement à l'arrêt de la session —
 *     sinon le bloc disparaissait entre deux appels du même run ;
 *  3. le texte du tour avance au rythme des deltas, la queue en brut — sinon il faut attendre la fin
 *     d'un paragraphe pour voir un mot de plus.
 */
const mount = (node: () => unknown) => {
  const root = document.createElement("div")
  document.body.appendChild(root)
  const dispose = render(node as () => never, root)
  return {
    root,
    dispose: () => {
      dispose()
      root.remove()
    },
  }
}

describe("rendu en direct", () => {
  test("le raisonnement s ouvre, s anime et affiche thinking pendant l appel", () => {
    const block = { id: "r1", text: "je réfléchis\n\nencore", streaming: true }
    const { root, dispose } = mount(() => <ReasoningLine block={block} />)
    const details = root.querySelector("details.turn-reasoning") as HTMLDetailsElement
    expect(details.open).toBe(true)
    expect(root.querySelector(".turn-reasoning-state")?.textContent).toBe("thinking")
    expect(root.querySelector(".turn-trace-live")).not.toBeNull()
    // Le texte est déjà là, sans clic : c'est ce qui rend le flux visible.
    expect(root.querySelector(".turn-reasoning-body")?.textContent).toContain("je réfléchis")
    dispose()
  })

  test("le raisonnement se referme quand l appel se termine", () => {
    const [block, setBlock] = createSignal({ id: "r1", text: "réfléchi", streaming: true })
    const { root, dispose } = mount(() => <ReasoningLine block={block()} />)
    const details = root.querySelector("details.turn-reasoning") as HTMLDetailsElement
    expect(details.open).toBe(true)
    setBlock({ id: "r1", text: "réfléchi", streaming: false })
    expect(details.open).toBe(false)
    dispose()
  })

  const turn = (streaming: boolean): ThreadTurn =>
    ({
      id: "t1",
      role: "assistant",
      text: "réponse",
      at: 0,
      streaming,
      entries: [
        {
          kind: "step",
          step: {
            kind: "step",
            id: "s1",
            callID: "c1",
            tool: "read",
            state: streaming ? "running" : "executed",
            title: "a.ts",
            startedAt: 0,
            endedAt: undefined,
          },
        },
      ],
    }) as unknown as ThreadTurn

  test("la trajectoire reste ouverte a la fin du tour tant que la session tourne", () => {
    const [streaming, setStreaming] = createSignal(true)
    const { root, dispose } = mount(() => (
      <Turn turn={() => turn(streaming())} sessionRunning={true} />
    ))
    const details = root.querySelector("details.turn-trace") as HTMLDetailsElement
    expect(details.open).toBe(true)
    setStreaming(false)
    // Le tour est fini, la session travaille encore : le bloc ne doit pas se refermer sous les yeux.
    expect(details.open).toBe(true)
    dispose()
  })

  test("la trajectoire se referme quand la session s arrete", () => {
    const [running, setRunning] = createSignal(true)
    const { root, dispose } = mount(() => (
      <Turn turn={() => turn(true)} sessionRunning={running()} />
    ))
    const details = root.querySelector("details.turn-trace") as HTMLDetailsElement
    expect(details.open).toBe(true)
    setRunning(false)
    expect(details.open).toBe(false)
    dispose()
  })

  test("le texte en cours est rendu en deux parties : markdown fige et queue brute", () => {
    const text = "Premier paragraphe.\n\nDeuxième en cou"
    const { root, dispose } = mount(() => <TurnText text={text} role="assistant" streaming={true} />)
    expect(root.querySelectorAll(".md").length).toBe(1)
    expect(root.querySelector(".turn-text-tail")?.textContent).toBe("Deuxième en cou")
    dispose()
  })

  test("un texte fini est rendu d un seul bloc markdown", () => {
    const text = "Premier paragraphe.\n\nDeuxième paragraphe."
    const { root, dispose } = mount(() => <TurnText text={text} role="assistant" />)
    expect(root.querySelectorAll(".md").length).toBe(1)
    expect(root.querySelector(".turn-text-tail")).toBeNull()
    dispose()
  })
})
