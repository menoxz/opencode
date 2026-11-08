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

/** Une étape d'outil terminée, forme minimale telle que la projection la produit. */
const makeStep = (id: string) => ({
  kind: "step" as const,
  step: {
    kind: "step" as const,
    id,
    callID: id,
    tool: "read",
    state: "executed" as const,
    title: "a.ts",
    startedAt: 0,
    endedAt: 1,
  },
})

describe("rendu en direct", () => {
  /**
   * Demande du 2026-11-08 : le bloc **ne s'ouvre pas** pendant le stream. Ouvrir d'office poussait la
   * réponse vers le bas à chaque appel. Ce qui reste, et qui suffit à lire l'état : l'arc qui tourne et
   * le mot `thinking` — sans rien déplier, et sans monter le texte au repos.
   */
  test("le raisonnement reste ferme pendant l appel, avec l arc et thinking", () => {
    const block = { id: "r1", text: "je réfléchis\n\nencore", streaming: true }
    const { root, dispose } = mount(() => <ReasoningLine block={block} />)
    const details = root.querySelector("details.turn-reasoning") as HTMLDetailsElement
    expect(details.open).toBe(false)
    expect(root.querySelector(".turn-reasoning-state")?.textContent).toBe("thinking")
    expect(root.querySelector(".turn-trace-live")).not.toBeNull()
    expect(root.querySelector(".turn-reasoning-body")).toBeNull()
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
          kind: "reasoning",
          block: { id: "r0", text: "je réfléchis", streaming: false },
        },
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

  /**
   * Demande du 2026-11-08 : « une fois que l'animation en cours du bloc s'arrête, vérifier si le bloc
   * est déplié et le plier ».
   *
   * L'arc d'une section s'arrête quand la section cesse de travailler — ici quand le tour n'est plus
   * en cours. À cet instant, un bloc encore déplié se plie : plus rien n'y bouge, et il pousse la
   * réponse hors de l'écran.
   */
  test("le bloc se plie quand l arc s arrete", () => {
    const [streaming, setStreaming] = createSignal(true)
    const { root, dispose } = mount(() => <Turn turn={() => turn(streaming())} sessionRunning={true} />)
    const details = root.querySelector("details.turn-trace") as HTMLDetailsElement
    expect(details.open).toBe(true)
    setStreaming(false)
    expect(details.open).toBe(false)
    dispose()
  })

  test("un bloc ferme a la main ne se rouvre pas pendant l execution", () => {
    const [streaming, setStreaming] = createSignal(true)
    const { root, dispose } = mount(() => <Turn turn={() => turn(streaming())} sessionRunning={true} />)
    const details = root.querySelector("details.turn-trace") as HTMLDetailsElement
    details.open = false
    details.dispatchEvent(new Event("toggle"))
    // Nouvelle projection en cours d'exécution : la fermeture volontaire tient.
    setStreaming(true)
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

  /**
   * Le défaut signalé le 2026-11-08 : des blocs de **plus d'une ligne** s'affichaient nus, sans en-tête.
   *
   * Cause : le choix « une ligne / plusieurs » était un `if` JS, évalué **une seule fois** à la création.
   * Un tour qui commençait par un raisonnement seul restait dans la branche « une ligne » même quand cinq
   * étapes s'y ajoutaient. Le test monte d'abord une entrée, puis trois : l'en-tête doit apparaître.
   */
  test("un tour qui grandit passe de la ligne nue au bloc avec en-tete", () => {
    const [entries, setEntries] = createSignal<ThreadTurn["entries"]>([
      { kind: "reasoning", block: { id: "r1", text: "réfléchit", streaming: false } },
    ])
    const build = (): ThreadTurn =>
      ({
        id: "t1",
        role: "assistant",
        text: "",
        at: 0,
        streaming: true,
        entries: entries(),
      }) as unknown as ThreadTurn

    const { root, dispose } = mount(() => <Turn turn={build} />)
    // Une seule ligne : pas d'en-tête, la ligne est nue.
    expect(root.querySelector("details.turn-trace")).toBeNull()

    setEntries([
      { kind: "reasoning", block: { id: "r1", text: "réfléchit", streaming: false } },
      makeStep("s1"),
      makeStep("s2"),
    ])
    // Plusieurs lignes : le bloc doit apparaître, avec son en-tête.
    expect(root.querySelector("details.turn-trace")).not.toBeNull()
    expect(root.querySelector(".turn-trace-head")).not.toBeNull()
    dispose()
  })

  /**
   * Demande du 2026-11-08 : l'arc d'un bloc d'outils tourne **tant que l'agent n'a pas produit de texte
   * brut**. Il ne doit donc pas s'arrêter au dernier outil terminé : un tour qui réfléchit encore après
   * son dernier appel est toujours en train de travailler.
   */
  test("l arc tourne jusqu au texte de l agent, pas jusqu au dernier outil", () => {
    const steps = [makeStep("s1"), makeStep("s2")]
    const [entries, setEntries] = createSignal<ThreadTurn["entries"]>(steps)
    const build = (): ThreadTurn =>
      ({
        id: "t1",
        role: "assistant",
        text: "",
        at: 0,
        streaming: true,
        entries: entries(),
      }) as unknown as ThreadTurn

    const { root, dispose } = mount(() => <Turn turn={build} />)
    expect(root.querySelector(".turn-trace-live")).not.toBeNull()

    // Un texte de l'agent arrive : il clôt la trajectoire, donc l'arc de ce bloc s'arrête.
    setEntries([...steps, { kind: "text", text: "voilà" }])
    expect(root.querySelector(".turn-trace-live")).toBeNull()
    dispose()
  })
})
