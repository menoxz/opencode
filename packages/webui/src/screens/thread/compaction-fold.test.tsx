import { describe, expect, test } from "vitest"
import { render } from "solid-js/web"
import type { ThreadTurn } from "../../domain/thread"
import { Turn } from "./parts/Turn"

/**
 * Le repli du résumé de compaction (demande du 2026-11-08 : « le texte de compaction pollue l'interface,
 * ne l'afficher que quand l'utilisateur a décidé d'aller le lire »).
 *
 * Ce que ces tests tiennent : un tour de compaction rend un `<details>` **fermé** — donc le texte est
 * dans le document mais pas à l'écran —, l'en-tête annonce ce qu'il cache et son volume, et un tour
 * ordinaire n'est pas replié. Ce qu'ils ne tiennent pas : le fait qu'un navigateur honore `details`
 * fermé, ce qui est mesuré sur la page réelle, pas en jsdom.
 */

function turn(over: Partial<ThreadTurn>): ThreadTurn {
  return {
    id: "turn-1",
    role: "assistant",
    text: "",
    entries: [],
    at: 0,
    streaming: false,
    done: true,
    ...over,
  }
}

function mount(node: () => unknown) {
  const root = document.createElement("div")
  document.body.appendChild(root)
  const dispose = render(node as () => never, root)
  return { root, dispose }
}

describe("compaction", () => {
  test("le résumé est replié, et l'en-tête dit ce qu'il cache", () => {
    const text = "x".repeat(1234)
    const { root, dispose } = mount(() => (
      <Turn turn={turn({ compaction: true, text, entries: [{ kind: "text", text: "Résumé interne" }] })} />
    ))

    const details = root.querySelector("details.turn-fold")
    expect(details).not.toBeNull()
    // Fermé : c'est la demande. `open` absent = le contenu n'est pas déroulé.
    expect(details?.hasAttribute("open")).toBe(false)
    expect(root.querySelector(".turn-fold-label")?.textContent).toBe("Context summarized")
    // Le volume, groupé : on sait ce qu'on ouvre avant de l'ouvrir.
    expect(root.querySelector(".turn-fold-count")?.textContent).toBe("1,234 characters")
    // Le texte est bien rendu, à l'intérieur du pli — donc disponible à l'ouverture, pas supprimé.
    expect(root.querySelector(".turn-fold-body")?.textContent).toContain("Résumé interne")

    dispose()
    root.remove()
  })

  test("un tour ordinaire n'est pas replié", () => {
    const { root, dispose } = mount(() => (
      <Turn turn={turn({ entries: [{ kind: "text", text: "Une réponse normale" }] })} />
    ))

    expect(root.querySelector("details.turn-fold")).toBeNull()
    expect(root.textContent).toContain("Une réponse normale")

    dispose()
    root.remove()
  })
})
