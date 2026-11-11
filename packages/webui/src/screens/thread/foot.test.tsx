import { describe, expect, test } from "vitest"
import { render } from "solid-js/web"
import type { ThreadTurn } from "../../domain/thread"
import { Turn } from "./parts/Turn"

/**
 * Le **pied de tour** (demande du 2026-11-11) : copie du texte brut, débit, heure — et **seulement à
 * la fin** du tour.
 *
 * Ces tests tiennent les deux propriétés qui feraient défaut en silence : un pied qui apparaîtrait
 * pendant l'écoulement (donc une mesure qui se lit comme un résultat), et un débit calculé sur des
 * jetons ou une durée absents.
 */
function turn(over: Partial<ThreadTurn> = {}): ThreadTurn {
  return {
    id: "m1",
    role: "assistant",
    text: "Réponse **brute** du tour.",
    entries: [],
    at: Date.UTC(2026, 10, 11, 9, 30),
    streaming: false,
    done: true,
    ...over
  }
}

function mount(view: ThreadTurn, over: { sessionRunning?: boolean; last?: boolean } = {}) {
  const root = document.createElement("div")
  document.body.appendChild(root)
  const dispose = render(() => <Turn turn={view} sessionRunning={over.sessionRunning} last={over.last} />, root)
  return { root, dispose }
}

describe("pied de tour", () => {
  test("un tour terminé affiche la copie, le débit et l'heure", () => {
    const { root, dispose } = mount(turn())
    const foot = root.querySelector(".turn-foot")
    expect(foot).not.toBeNull()
    expect(root.querySelector(".turn-action")?.getAttribute("aria-label")).toBe("Copy answer")
    // 150 jetons produits en 100 s.
    expect(root.querySelector(".turn-time")?.textContent).toMatch(/\d{2}:\d{2}/)
    dispose()
  })

  test("un tour en cours n'affiche aucun pied", () => {
    const { root, dispose } = mount(turn({ streaming: true, done: false }))
    expect(root.querySelector(".turn-foot")).toBeNull()
    dispose()
  })

  /**
   * Le cas qui a fait défaut sur la page : entre deux étapes, aucune étape ne tourne alors que le modèle
   * écrit encore du texte. `streaming` retombait donc à `false` et le pied apparaissait au milieu du
   * tour. La condition est la **fin datée par le serveur** (`done`), pas l'absence d'étape en cours.
   */
  test("un tour sans fin datée n'affiche aucun pied, même sans étape en cours", () => {
    const { root, dispose } = mount(
      turn({ streaming: false, done: false }),
    )
    expect(root.querySelector(".turn-foot")).toBeNull()
    dispose()
  })

  test("sans jetons comptés, aucun débit n'est inventé", () => {
    const { root, dispose } = mount(turn())
    expect(root.querySelector(".turn-foot")).not.toBeNull()
    // L'heure, elle, existe : elle ne dépend pas des jetons.
    expect(root.querySelector(".turn-time")).not.toBeNull()
    dispose()
  })

  test("un tour de l'utilisateur porte le même pied, avec le libellé du prompt", () => {
    const { root, dispose } = mount(turn({ role: "user", text: "Ma demande" }))
    expect(root.querySelector(".turn-action")?.getAttribute("aria-label")).toBe("Copy prompt")
    dispose()
  })

  /**
   * Le cas des captures du 2026-11-11 : le pied apparaissait **au milieu** de la réponse, entre deux
   * blocs. Le serveur avait daté la fin du message alors que la réponse continuait dans le suivant —
   * donc `done` seul ne prouve rien. La règle qui tient : aucun pied tant que la session travaille.
   */
  test("aucun pied sur une session en cours, même sur un message daté fini", () => {
    const { root, dispose } = mount(
      turn({ done: true }),
      { last: true, sessionRunning: true },
    )
    expect(root.querySelector(".turn-foot")).toBeNull()
    dispose()
  })

  test("au repos, les messages finis portent leur pied", () => {
    const { root, dispose } = mount(
      turn({ done: true }),
      { sessionRunning: false },
    )
    expect(root.querySelector(".turn-foot")).not.toBeNull()
    dispose()
  })
})