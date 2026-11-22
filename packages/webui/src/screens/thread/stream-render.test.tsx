import { describe, expect, test } from "vitest"
import { createSignal } from "solid-js"
import { render } from "solid-js/web"
import type { ThreadTurn } from "../../domain/thread"
import { ReasoningLine } from "./parts/ReasoningLine"
import { Turn } from "./parts/Turn"
import { TurnText } from "./parts/TurnText"

/**
 * Le **rendu en direct** (règle du 2026-11-08) : tout est affiché à plat.
 *
 * Ce qui a changé, et pourquoi ces tests ont été réécrits : les trajectoires étaient repliées derrière
 * un en-tête « N calls · M steps ». Mesuré, **784 sur ~1 000** ne contenaient qu'une ligne — un pli qui
 * cache une ligne coûte un clic pour rien — et les autres obligeaient à cliquer pour comprendre un
 * tour. Le pli est supprimé : raisonnements, outils et textes se lisent dans l'ordre, directement.
 *
 * Ce qui reste replié : le **raisonnement seul**, fermé par défaut, avec son arc et le mot `thinking`
 * pour dire qu'il travaille sans occuper l'écran.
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

const turn = (streaming: boolean, entries: ThreadTurn["entries"]): ThreadTurn =>
  ({
    id: "t1",
    role: "assistant",
    text: "réponse",
    at: 0,
    streaming,
    entries,
  }) as unknown as ThreadTurn

describe("rendu en direct", () => {
  test("le raisonnement reste ferme pendant l appel, avec les etincelles et Thinking", () => {
    const block = { id: "r1", text: "je réfléchis\n\nencore", streaming: true }
    const { root, dispose } = mount(() => <ReasoningLine block={block} />)
    const details = root.querySelector("details.turn-reasoning") as HTMLDetailsElement
    expect(details.open).toBe(false)
    expect(root.querySelector(".turn-reasoning-label")?.textContent).toBe("Thinking")
    // D-0020 : l'état vivant **remplace** le pictogramme pendant l'appel — plus d'étincelles, et le
    // spinner est le premier élément de la ligne.
    expect(root.querySelector('.turn-reasoning-head [data-icon="sparkles"]')).toBeNull()
    expect(root.querySelector(".turn-reasoning-head .ui-spinner")).not.toBeNull()
    expect(root.querySelector(".turn-trace-live")).toBeNull()
    expect(root.querySelector(".turn-reasoning-body")).toBeNull()
    dispose()
  })

  /**
   * Le tour ne produit **aucun** bloc de trajectoire : ses lignes sont posées directement dans
   * l'article. C'est la simplification demandée — « afficher directement tout ».
   */
  test("le tour affiche ses lignes a plat, sans bloc de trajectoire", () => {
    const entries = [
      { kind: "reasoning" as const, block: { id: "r1", text: "je réfléchis", streaming: false } },
      makeStep("s1"),
      makeStep("s2"),
    ]
    const { root, dispose } = mount(() => <Turn turn={() => turn(true, entries)} />)
    expect(root.querySelector("details.turn-trace")).toBeNull()
    expect(root.querySelector(".turn-trace-head")).toBeNull()
    // Les deux étapes sont montées, dans un conteneur plat.
    expect(root.querySelectorAll(".step").length).toBe(2)
    dispose()
  })

  test("un tour qui grandit n ajoute aucun en-tete : les lignes s ajoutent", () => {
    const [entries, setEntries] = createSignal<ThreadTurn["entries"]>([makeStep("s1")])
    const { root, dispose } = mount(() => <Turn turn={() => turn(true, entries())} />)
    expect(root.querySelectorAll(".step").length).toBe(1)
    setEntries([makeStep("s1"), makeStep("s2"), makeStep("s3")])
    expect(root.querySelectorAll(".step").length).toBe(3)
    expect(root.querySelector("details.turn-trace")).toBeNull()
    dispose()
  })

  /**
   * Correctif du 2026-11-11 : « le texte est tantôt rendu en markdown, tantôt non, ça produit un
   * flicker ». La queue brute a disparu — le Markdown s'applique dès le premier caractère, et c'est le
   * gras ci-dessous qui le prouve : avec l'ancien découpage, `**cou**` s'affichait tel quel tant que le
   * paragraphe n'était pas terminé.
   */
  test("un texte en cours est rendu en markdown, sans queue brute", () => {
    const text = "Premier paragraphe.\n\nDeuxième en **cou**"
    const { root, dispose } = mount(() => <TurnText text={text} role="assistant" streaming={true} />)
    expect(root.querySelectorAll(".md").length).toBe(1)
    expect(root.querySelector(".turn-text-tail")).toBeNull()
    expect(root.querySelector("strong")?.textContent).toBe("cou")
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
   * Demande du 2026-11-08 : « réaffiche aussi les messages bruts dans l'ordre avec les exécutions
   * d'outils ». L'ordre affiché est l'ordre reçu — raisonnement, texte, outil, texte — sans tri ni
   * regroupement.
   */
  test("texte et outils sont rendus dans l ordre des entrees", () => {
    const entries = [
      { kind: "reasoning" as const, block: { id: "r1", text: "réfléchit", streaming: false } },
      { kind: "text" as const, text: "je vais lire" },
      makeStep("s1"),
      { kind: "text" as const, text: "voilà le résultat" },
    ]
    const { root, dispose } = mount(() => <Turn turn={() => turn(true, entries)} />)
    const order = [...root.querySelector(".turn")!.children]
      .filter(
        (el) =>
          el.classList.contains("turn-text") ||
          el.classList.contains("turn-reasoning") ||
          el.classList.contains("step"),
      )
      .map((el) =>
        el.classList.contains("turn-text") ? "text" : el.classList.contains("step") ? "step" : "reasoning",
      )
    expect(order).toEqual(["reasoning", "text", "step", "text"])
    dispose()
  })

  /**
   * D-0012 (mesuré) : l'icône ne doit **pas** changer de dessin en cours de route. D-0020 corrige le
   * point suivant : le spinner **remplace** les étincelles pendant l'appel au lieu de s'y ajouter (un
   * état posé après le mot se perd), et les étincelles reviennent seules à la fin, avec le passé.
   */
  test("le raisonnement garde son icone pendant le stream et apres", () => {
    const [streaming, setStreaming] = createSignal(true)
    const { root, dispose } = mount(() => (
      <ReasoningLine block={{ id: "r1", text: "réfléchit", streaming: streaming() }} />
    ))
    const head = () => root.querySelector(".turn-reasoning-head")

    // Pendant le stream : l'état vivant prend la place du pictogramme (D-0020).
    expect(head()!.querySelector('[data-icon="sparkles"]')).toBeNull()
    expect(head()!.querySelector(".ui-spinner")).not.toBeNull()
    expect(root.querySelector(".turn-trace-live")).toBeNull()
    expect(root.querySelector(".turn-reasoning-label")?.textContent).toBe("Thinking")

    setStreaming(false)
    // Après le stream : les étincelles reprennent leur place, le mot passe au passé.
    expect(head()!.querySelector('[data-icon="sparkles"]')).not.toBeNull()
    expect(root.querySelector(".turn-trace-live")).toBeNull()
    expect(root.querySelector(".turn-reasoning-label")?.textContent).toBe("Thought")
    dispose()
  })
})
