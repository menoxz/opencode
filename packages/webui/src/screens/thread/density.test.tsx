import { beforeEach, describe, expect, test } from "vitest"
import { render } from "solid-js/web"
import type { StreamMessage, ThreadPart } from "../../domain/stream"
import { toPart } from "../../domain/stream"
import { threadTurns, type ThreadTurn } from "../../domain/thread"
import { Turn } from "./parts/Turn"

/**
 * L0 — garde de **densité** du fil (`ADR-017` §H, `AC-1`a, `AC-4`, `AC-12`).
 *
 * Ce que ces tests tiennent, et pourquoi ils sont écrits maintenant : le lot L0 existe pour rendre
 * les lots suivants *mesurables* (`ADR-014:151-153`, doctrine « les tests d'abord »). Trois
 * invariants, chacun réfutable :
 *
 *  1. **`AC-1`a** — pour K parts `tool` projetées, le rendu produit **exactement K** lignes d'action.
 *     Ni une de plus (une ligne de comptabilité ne doit pas apparaître), ni une de moins (une action
 *     réelle ne doit pas disparaître) ;
 *  2. **`AC-4`** — au repos, aucun badge, compteur ni pastille dans le tour ;
 *  3. **`AC-4`** — une part `step-start` / `step-finish` ne produit aucune ligne ;
 *  4. **`AC-12`** — le budget de nœuds par écran est **enregistré** comme référence, borné.
 *
 * Le sélecteur de la ligne d'action est celui du dépôt : `details.step` (`parts/StepLine.tsx:63`),
 * avec `classList={{ is-<state> }}`. Les fixtures réutilisent la forme exacte de
 * `thread-ui.test.tsx` / `stream-render.test.tsx` : aucune seconde projection n'est construite.
 */

const toolPart = (id: string, extra: Partial<Extract<ThreadPart, { kind: "step" }>> = {}): ThreadPart => ({
  kind: "step",
  id,
  callID: id,
  tool: "bash",
  state: "executed",
  title: "npm test",
  startedAt: 1000,
  endedAt: 1600,
  ...extra,
})

const message = (parts: StreamMessage["parts"], id = "m1"): StreamMessage => ({ id, role: "assistant", parts })

/** Un tour tel que la projection le produit — jamais un objet fabriqué à la main. */
const turnOf = (parts: StreamMessage["parts"], now = 3000): ThreadTurn => {
  const [turn] = threadTurns([message(parts)], now)
  if (!turn) throw new Error("fixture invalide : la projection a écarté le tour")
  return turn
}

const mount = (turn: ThreadTurn | (() => ThreadTurn)) => {
  const root = document.createElement("div")
  document.body.appendChild(root)
  const dispose = render(() => <Turn turn={turn} />, root)
  return {
    root,
    dispose: () => {
      dispose()
      root.remove()
    },
  }
}

/**
 * Le bruit interdit au repos par `AC-4` : badge, pastille, compteur, et la pastille de direct
 * (`.turn-live`, un halo décoratif — `parts/Turn.tsx:79`).
 *
 * Le sélecteur porte sur des **classes réelles du dépôt** (`home-badge`, `thread-loading-badge`,
 * `todo-count`, `turn-fold-count`, `agents-total`, `.turn-live`) : une classe inventée rendrait
 * l'assertion vraie par construction, ce que le contrôle positif ci-dessous interdit.
 */
const NOISE = '[class*="badge"], [class*="pill"], [class*="count"], .turn-live'

beforeEach(() => {
  document.body.innerHTML = ""
})

describe("densité — une part tool, une ligne d'action (AC-1a)", () => {
  test("K parts tool rendent exactement K lignes d'action", () => {
    const parts = [toolPart("a"), toolPart("b"), toolPart("c")]
    const { root, dispose } = mount(turnOf(parts))

    // Le sélecteur du dépôt : `details.step`. `querySelectorAll(".step")` seul accepterait un nœud
    // décoratif portant la classe ; la forme élémentaire est ce qui compte.
    expect(root.querySelectorAll("details.step").length).toBe(parts.length)
    expect(root.querySelectorAll("details.step").length).toBe(3)
    dispose()
  })

  test("chaque ligne d'action porte son verbe et son objet, dans l'ordre des parts", () => {
    const parts = [toolPart("a", { title: "npm test" }), toolPart("b", { tool: "read", title: "a.ts" })]
    const { root, dispose } = mount(turnOf(parts))

    const verbs = [...root.querySelectorAll(".step-verb")].map((node) => node.textContent)
    const titles = [...root.querySelectorAll(".step-title")].map((node) => node.textContent)
    // Deux noms d'outils, deux verbes distincts : la ligne dit *ce qui est fait*, pas le nom de l'outil.
    expect(verbs.length).toBe(2)
    expect(titles).toEqual(["npm test", "a.ts"])
    // Aucun conteneur intermédiaire ne regroupe les lignes (le repli global a été retiré) : les
    // `details.step` restent les seules lignes de l'article. Depuis L1, chacun est enveloppé par l'hôte
    // de son infobulle (`ui/Tooltip`, `display: contents`), qui ne met rien en boîte et ne regroupe rien
    // — un `summary` déplacé sous un autre parent perdrait son pli natif, mesuré le 2026-11-20. La
    // garde tient donc sur l'**unique** intermédiaire autorisé.
    const lines = [...root.querySelectorAll(".turn details.step")]
    expect(lines.length).toBe(2)
    expect(
      lines.every((line) => {
        const parent = line.parentElement
        return parent?.classList.contains("turn") === true || parent?.classList.contains("ui-tip-host") === true
      }),
    ).toBe(true)
    dispose()
  })

  test("une part qui n'est pas un outil n'ajoute aucune ligne d'action", () => {
    const parts: StreamMessage["parts"] = [
      { kind: "text", id: "t1", text: "Je lance les tests." },
      toolPart("a"),
      { kind: "reasoning", id: "r1", text: "il faut vérifier", startedAt: 1000, endedAt: 2000 },
    ]
    const { root, dispose } = mount(turnOf(parts))
    // Trois entrées, **une seule** action : le texte et le raisonnement ne sont pas des actions.
    expect(root.querySelectorAll("details.step").length).toBe(1)
    dispose()
  })
})

describe("densité — aucun bruit au repos (AC-4)", () => {
  test("un tour au repos ne porte ni badge, ni compteur, ni pastille", () => {
    const { root, dispose } = mount(turnOf([toolPart("a", { meta: { count: 100 }, tool: "glob" })]))

    // Au repos : toutes les étapes sont `executed`, donc rien ne travaille.
    expect(root.querySelectorAll(NOISE).length).toBe(0)
    dispose()
  })

  test("contrôle positif — le sélecteur de bruit mord là où le bruit existe", () => {
    // Un tour **en cours** porte la pastille de direct : si le sélecteur ne la voyait pas, le test
    // précédent serait vrai par construction et ne garderait rien.
    const live = mount(turnOf([toolPart("a", { state: "running", endedAt: undefined })]))
    expect(live.root.querySelectorAll(NOISE).length).toBe(1)
    expect(live.root.querySelector(".turn-live")).not.toBeNull()
    live.dispose()

    // Et il disparaît au repos — c'est la transition, pas l'absence initiale, qui est mesurée.
    const settled = mount(turnOf([toolPart("b")]))
    expect(settled.root.querySelector(".turn-live")).toBeNull()
    expect(settled.root.querySelectorAll(NOISE).length).toBe(0)
    settled.dispose()
  })

  test("aucun « +0 −0 » ne s'affiche pour un outil sans changement", () => {
    // `AC-4` nomme explicitement ce cas : `+0 −0 · 0 fichier` au lieu de rien.
    const { root, dispose } = mount(turnOf([toolPart("a", { tool: "edit" })]))
    expect(root.querySelector(".step-diff")).toBeNull()
    expect(root.textContent ?? "").not.toMatch(/[+−]\s*0/)
    dispose()
  })
})

describe("densité — la comptabilité reste invisible (AC-4)", () => {
  test("step-start / step-finish ne produisent aucune ligne d'action", () => {
    // Les parts brutes du serveur, telles qu'elles arrivent : la comptabilité est écartée à la
    // projection (`domain/stream.ts:299`), donc elle n'atteint jamais le rendu.
    const raw = [
      { type: "step-start", id: "p1" },
      {
        type: "tool",
        id: "p2",
        callID: "c1",
        tool: "bash",
        state: { status: "completed", title: "npm test", input: { command: "npm test" }, output: "42 passed", time: { start: 1000, end: 1600 } },
      },
      { type: "step-finish", id: "p3" },
    ]
    const parts = raw.flatMap((part) => {
      const projected = toPart(part, "s1", "m1")
      return projected ? [projected] : []
    })
    expect(parts.length).toBe(1)

    const { root, dispose } = mount(turnOf(parts))
    // Une seule ligne : celle de l'outil. Aucune ligne de phase.
    expect(root.querySelectorAll("details.step").length).toBe(1)
    expect(root.textContent ?? "").not.toMatch(/step-(start|finish)/)
    dispose()
  })

  test("un message fait uniquement de step-start ne produit aucun tour", () => {
    const only = toPart({ type: "step-start", id: "p1" }, "s1", "m1")
    expect(only).toBeUndefined()
    // Sans part projetée, la projection écarte le message : un tour vide n'informe de rien.
    expect(threadTurns([message([])], 3000).length).toBe(0)
  })
})

/**
 * `AC-12` — le budget de nœuds par écran, **enregistré comme référence**.
 *
 * La borne n'est pas une cible de conception : c'est un plafond de régression. Mesuré sur HEAD le
 * 2026-11-20, fixture ci-dessous : 3 lignes d'action = **43 nœuds** (≈14 par ligne, entrée et sortie
 * montées dans le DOM mais repliées). Le plafond de 64 laisse ~49 % de marge ; le franchir signifie
 * qu'une ligne s'est mise à monter du DOM qu'elle n'affichait pas — la densité au repos a régressé.
 */
const NODE_BUDGET_3_STEPS = 64

describe("densité — budget de nœuds (référence AC-12)", () => {
  test("trois lignes d'action tiennent sous le plafond mesuré", () => {
    const parts = [toolPart("a", { input: "npm test", output: "42 passed" }), toolPart("b"), toolPart("c")]
    const { root, dispose } = mount(turnOf(parts))

    const nodes = root.querySelectorAll("*").length
    console.info(`[L0/densité] 3 lignes d'action = ${nodes} nœuds (plafond ${NODE_BUDGET_3_STEPS})`)
    expect(root.querySelectorAll("details.step").length).toBe(3)
    expect(nodes).toBeGreaterThan(3)
    expect(nodes).toBeLessThanOrEqual(NODE_BUDGET_3_STEPS)
    dispose()
  })
})
