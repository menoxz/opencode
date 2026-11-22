import { createSignal } from "solid-js"
import { beforeAll, beforeEach, describe, expect, test } from "vitest"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { render } from "solid-js/web"
import type { StreamMessage, ThreadPart } from "../../domain/stream"
import { toPart } from "../../domain/stream"
import { threadTurns, type ThreadTurn } from "../../domain/thread"
import { Turn, freshnessContext } from "./parts/Turn"
import { TurnWindow } from "./parts/TurnWindow"
import { freshIds } from "./window"
import { toolFamily } from "./step-identity"
import { FALLBACK_HEIGHT, stickyRange, tailRange, turnOffsets } from "./window"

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

const mount = (turn: ThreadTurn | (() => ThreadTurn), liveId?: string) => {
  const root = document.createElement("div")
  document.body.appendChild(root)
  const dispose = render(() => <Turn turn={turn} liveId={liveId} />, root)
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
 * La borne n'est pas une cible de conception : c'est un plafond de régression. Mesuré le 2026-11-21,
 * fixture ci-dessous : 3 lignes d'action = **31 nœuds** (43 avant L6, quand l'entrée et la sortie
 * étaient montées dans le DOM quoique repliées). Le plafond de 64 laisse ~106 % de marge et reste donc
 * un garde de régression, pas un objectif : le franchir signifie qu'une ligne s'est remise à monter du
 * DOM qu'elle n'affiche pas.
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

/**
 * L6 — le détail n'est **pas monté au repos** (`AC-12`) : une part d'outil tient une ligne, et
 * l'entrée/sortie n'existe dans le DOM qu'une fois le `<details>` ouvert. Le contrôle est double,
 * parce qu'un `querySelector` absent ne prouve rien à lui seul : le même sélecteur doit **trouver**
 * les blocs après l'ouverture.
 */
describe("densité — le détail n'est pas monté au repos (AC-12)", () => {
  test("au repos aucun .step-blocks ; à l'ouverture, l'entrée et la sortie apparaissent", async () => {
    const { root, dispose } = mount(turnOf([toolPart("a", { input: "npm test", output: "42 passed" })]))
    const details = root.querySelector("details.step") as HTMLDetailsElement
    expect(details).not.toBeNull()
    expect(details.open).toBe(false)
    expect(root.querySelector(".step-blocks")).toBeNull()
    expect(root.querySelectorAll(".step-block").length).toBe(0)

    details.open = true
    details.dispatchEvent(new Event("toggle"))
    await Promise.resolve()

    expect(root.querySelector(".step-blocks")).not.toBeNull()
    expect([...root.querySelectorAll(".step-block")].map((node) => node.className)).toEqual([
      "step-block is-input",
      "step-block is-output",
    ])
    expect(root.querySelector(".step-block.is-input .step-block-body")?.textContent).toBe("npm test")
    expect(root.querySelector(".step-block.is-output .step-block-body")?.textContent).toBe("42 passed")
    dispose()
  })

  /**
   * `AC-12`, deuxième moitié : « le processus ne se replie pas à l'arrivée du résultat ». Le pas est
   * ouvert **pendant** l'exécution, puis passe à `executed` : le nœud survit (clé stable `step:<id>`),
   * donc son état d'ouverture aussi. Un `createEffect` qui écrirait `setOpen(false)` sur changement
   * d'état ferait échouer cette assertion — c'est exactement le comportement interdit.
   */
  test("un pas ouvert reste ouvert quand l'exécution se termine", async () => {
    const [turn, setTurn] = createSignal(
      turnOf([toolPart("a", { state: "running", endedAt: undefined, input: "npm test" })]),
    )
    const { root, dispose } = mount(turn)
    const details = root.querySelector("details.step") as HTMLDetailsElement
    details.open = true
    details.dispatchEvent(new Event("toggle"))
    await Promise.resolve()
    expect(root.querySelector(".step-blocks")).not.toBeNull()

    setTurn(turnOf([toolPart("a", { state: "executed", output: "42 passed" })], 5000))
    await Promise.resolve()

    expect(root.querySelector(".step-state")?.textContent).toBe("done")
    expect(details.open).toBe(true)
    expect(root.querySelector(".step-blocks")).not.toBeNull()
    dispose()
  })
})

/**
 * `AC-4` / `AC-8` — un outil **inconnu** garde une ligne lisible : une icône de famille réelle, un
 * verbe, et jamais son identifiant technique recopié comme une phrase.
 */
describe("densité — un outil inconnu garde une ligne (AC-4, AC-8)", () => {
  test("mystery_tool : une ligne, une icône, aucun identifiant en clair", () => {
    const { root, dispose } = mount(turnOf([toolPart("m", { tool: "mystery_tool", title: "" })]))
    expect(root.querySelectorAll("details.step").length).toBe(1)
    expect(root.querySelector("details.step svg")).not.toBeNull()
    expect(root.querySelector(".step-verb")?.textContent).toBe("runs")
    expect(root.textContent ?? "").not.toContain("mystery_tool")
    dispose()
  })

  test("toolFamily rend toujours une famille, jamais une chaîne vide", () => {
    for (const tool of ["mystery_tool", "zzz", "web-browser_evaluate_script", ""]) {
      expect(toolFamily(tool).length).toBeGreaterThan(0)
    }
    expect(toolFamily("mystery_tool")).toBe("puzzle")
  })
})

/**
 * `AC-12`, première moitié — la surface et la **typographie** séparent le résultat du processus. La
 * règle vit dans le CSS ; ce test la relit, parce qu'une taille écrite à la main dans une feuille ne
 * se voit ni au typecheck ni dans un rendu jsdom (qui n'applique pas les feuilles liées par
 * `index.html`).
 */
describe("densité — typographie : le processus plus petit que le résultat (AC-12)", () => {
  const source = (file: string) => readFileSync(resolve(process.cwd(), "src/screens/thread", file), "utf8")
  /** Le corps d'une règle, ancrée en début de ligne pour ne pas attraper `.turn.is-user .turn-text`. */
  const rule = (css: string, selector: string) => {
    const start = css.indexOf(`\n${selector} {`)
    if (start < 0) throw new Error(`règle absente du CSS : ${selector}`)
    const open = css.indexOf("{", start)
    const close = css.indexOf("}", open)
    return css.slice(open, close)
  }

  test("la prose est en --fs-base, les lignes d'action en --fs-note", () => {
    expect(rule(source("thread.css"), ".turn-text")).toContain("font-size: var(--fs-base)")
    const steps = source("thread-steps.css")
    for (const selector of [".step-head", ".step-verb", ".step-title"]) {
      expect(rule(steps, selector)).toContain("font-size: var(--fs-note)")
    }
  })

  /**
   * `D-0009` M1, côté feuille : l'animation ne vise plus la classe qui existe toujours, mais celle que
   * seule une **première** apparition porte. Sans cette relecture, remettre `animation: turn-in` sur
   * `.turn` ne casserait aucun test de comportement — et le défaut reviendrait en silence, puisque
   * jsdom n'applique pas les feuilles.
   */
  test("les fondus d entrée sont conditionnés à .is-fresh (D-0009 M1)", () => {
    const css = source("thread.css")
    expect(css).toContain(".turn.is-fresh {")
    for (const selector of [".step.is-fresh", ".turn-reasoning.is-fresh", ".turn.is-fresh:not(.is-live) .turn-text"]) {
      expect(css).toContain(selector)
    }
    // Aucune règle ne rend l'animation inconditionnelle : c'est le rejeu au remontage qui est interdit.
    expect(css).not.toMatch(/\n {2}\.turn \{\n {4}animation: turn-in/)
    expect(css).not.toMatch(/\n {2}\.step,\n/)
  })
})

/**
 * `D-0009` M1 — la fenêtre remonte, elle ne rejoue pas.
 *
 * Le défaut : `turnWindow` démonte les tours hors écran et les remonte au retour, et `turn-in`/`line-in`
 * étaient posées sur la classe du tour et de la ligne. Chaque aller-retour dans le fil rejouait donc le
 * fondu d'entrée : le contenu semblait disparaître puis réapparaître pendant le défilement.
 *
 * Ce que jsdom peut en observer : il n'applique pas les feuilles, donc jamais l'animation. Ce qui se
 * contrôle ici est la **classe** `is-fresh` — celle que le CSS cible — et le fait qu'elle ne soit posée
 * qu'à la première apparition d'un identifiant.
 */
describe("fraîcheur — un identifiant déjà vu n'est jamais frais (D-0009 M1)", () => {
  test("freshIds ne rend chaque identifiant qu'une fois", () => {
    const seen = new Set<string>(["a"])
    expect([...freshIds(seen, ["a", "b", "c"])]).toEqual(["b", "c"])
    // Deuxième passage sur les mêmes identifiants : plus rien n'est neuf.
    expect([...freshIds(seen, ["a", "b", "c"])]).toEqual([])
    // L'ensemble retient ce qu'il a servi : c'est lui qui distingue « remonté » de « neuf ».
    expect([...seen].sort()).toEqual(["a", "b", "c"])
  })
})

/** Laisse passer deux frames : mesures et collage sont planifiés en `requestAnimationFrame`. */
const frame = async () => {
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
}

const VIEWPORT = 400

/**
 * Un fil de `count` tours, un par message : la fenêtre ne dépend que des hauteurs et du défilement.
 *
 * `clientHeight` et `scrollHeight` sont définis : sans eux la fenêtre s'ouvrirait en grand (800 px), et
 * un `scrollHeight` à `0` rendait `nearBottomAt` toujours vrai — donc un corps posé à `0` passait pour
 * « collé au bas » alors qu'il est **en haut** du fil. Depuis D-0011 le collage décide de l'intervalle
 * rendu, cette confusion rendrait tout le fil : la hauteur du fil est donc réelle.
 *
 * Aucune hauteur n'est mesurée ici (`getBoundingClientRect` vaut `0` en jsdom), donc chaque tour vaut
 * exactement `FALLBACK_HEIGHT` : c'est ce qui rend la géométrie calculable d'avance.
 */
const mountWindow = (turns: ThreadTurn[]) => {
  const body = document.createElement("div")
  document.body.appendChild(body)
  const root = document.createElement("div")
  body.appendChild(root)

  let scroll = 0
  Object.defineProperty(body, "scrollTop", {
    configurable: true,
    get: () => scroll,
    set: (value: number) => {
      scroll = value
    },
  })
  Object.defineProperty(body, "clientHeight", { configurable: true, get: () => VIEWPORT })
  Object.defineProperty(body, "scrollHeight", {
    configurable: true,
    get: () => turns.length * FALLBACK_HEIGHT,
  })

  const dispose = render(() => <TurnWindow turns={turns} body={() => body} />, root)
  return {
    root,
    get scrollTop() {
      return scroll
    },
    scrollTo: (value: number) => {
      scroll = value
      body.dispatchEvent(new Event("scroll"))
      body.dispatchEvent(new Event("wheel"))
    },
    dispose: () => {
      dispose()
      body.remove()
    },
  }
}

/**
 * Un fil de `count` échanges — une demande, une réponse — parce que la projection **fusionne** les
 * messages d'assistant consécutifs dans un seul tour : `count` réponses d'affilée ne feraient qu'un tour,
 * et la fenêtre n'aurait rien à démonter.
 */
const manyTurns = (count: number): ThreadTurn[] =>
  threadTurns(
    Array.from({ length: count }, (_, index) => [
      { id: `u${index}`, role: "user" as const, parts: [{ kind: "text" as const, id: `q${index}`, text: "demande" }] },
      message([{ kind: "text", id: `t${index}`, text: "ligne" }], `m${index}`),
    ]).flat(),
    3000,
  )

/** Un fil dont chaque tour porte une étape d'outil, pour observer la fraîcheur d'une **part**. */
const manyStepTurns = (count: number): ThreadTurn[] =>
  threadTurns(
    Array.from({ length: count }, (_, index) => [
      { id: `u${index}`, role: "user" as const, parts: [{ kind: "text" as const, id: `q${index}`, text: "demande" }] },
      message([toolPart(`a${index}`)], `m${index}`),
    ]).flat(),
    3000,
  )

describe("fraîcheur — un remontage de fenêtre ne rejoue pas l'entrée (D-0009 M1)", () => {
  /**
   * jsdom n'a pas `ResizeObserver` : `TurnWindow` l'installe pour suivre la hauteur du corps. Un
   * observateur inerte suffit — ces tests ne mesurent aucun redimensionnement, ils déplacent le
   * défilement à la main.
   */
  beforeAll(() => {
    const scope = globalThis as unknown as { ResizeObserver?: unknown }
    if (typeof scope.ResizeObserver !== "function") {
      scope.ResizeObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    }
  })

  test("le tour est frais à sa première apparition, puis reste monté sans redevenir frais", async () => {
    const turns = manyTurns(40)
    const view = mountWindow(turns)
    await frame()

    const first = view.root.querySelector('[data-turn-id="m0"]')
    expect(first).not.toBeNull()
    expect(first?.classList.contains("is-fresh")).toBe(true)
    const initial = view.root.querySelectorAll(".turn").length
    // La fenêtre rend une tranche : sans ça, le test ne prouverait rien du fenêtrage — et D-0010 ne
    // doit pas transformer le premier rendu en rendu intégral.
    expect(initial).toBeGreaterThan(0)
    expect(initial).toBeLessThan(turns.length)

    /**
     * `is-fresh` n'est qu'un **état d'animation** : jsdom n'exécute aucune feuille, donc on émet
     * l'événement que le navigateur émettrait à la fin du fondu. Depuis D-0010 la fenêtre ne démonte
     * plus le tour, donc cette classe ne serait jamais retirée avec son nœud.
     */
    first?.dispatchEvent(new Event("animationend", { bubbles: true }))
    expect(first?.classList.contains("is-fresh")).toBe(false)

    // Bas du fil : m0 **ne sort plus** de l'intervalle rendu — c'est exactement le défaut corrigé.
    view.scrollTo(4000)
    await frame()
    expect(view.root.querySelector('[data-turn-id="m0"]')).not.toBeNull()
    const explored = view.root.querySelectorAll(".turn").length
    expect(explored).toBeGreaterThanOrEqual(initial)

    // Retour en haut : rien n'a été démonté, donc rien n'a été remonté — et rien n'est redevenu neuf.
    view.scrollTo(0)
    await frame()

    const back = view.root.querySelector('[data-turn-id="m0"]')
    expect(back).not.toBeNull()
    expect(back?.classList.contains("is-fresh")).toBe(false)
    // L'intervalle collant ne se referme jamais : le nombre de tours rendus ne diminue pas.
    expect(view.root.querySelectorAll(".turn").length).toBeGreaterThanOrEqual(explored)
    expect(view.scrollTop).toBe(0)

    view.dispose()
  })

  test("une part neuve est fraîche, et ne l'est plus quand on revient sur son tour", async () => {
    const view = mountWindow(manyStepTurns(40))
    await frame()

    const line = view.root.querySelector('[data-turn-id="m0"] details.step')
    expect(line).not.toBeNull()
    expect(line?.classList.contains("is-fresh")).toBe(true)
    line?.dispatchEvent(new Event("animationend", { bubbles: true }))
    expect(line?.classList.contains("is-fresh")).toBe(false)

    view.scrollTo(4000)
    await frame()
    // Le tour reste monté : c'est le démontage qui faisait croire au retour d'une ligne neuve.
    expect(view.root.querySelector('[data-turn-id="m0"]')).not.toBeNull()

    view.scrollTo(0)
    await frame()

    const back = view.root.querySelector('[data-turn-id="m0"] details.step')
    expect(back).not.toBeNull()
    expect(back?.classList.contains("is-fresh")).toBe(false)

    view.dispose()
  })

  /**
   * `D-0010` — l'intervalle rendu est l'union des fenêtres déjà vues : jamais de trou.
   *
   * Deux invariants, chacun réfutable : aucun espaceur **entre** deux tours rendus (un trou visible au
   * milieu du fil), et la somme `before + rendu + after` égale la hauteur du fil (un espaceur qui ment
   * ferait sauter la barre de défilement ou le `scrollTop`).
   */
  test("aucun espaceur entre deux tours rendus, et les bornes totalisent le fil", async () => {
    const turns = manyTurns(40)
    const view = mountWindow(turns)
    await frame()
    view.scrollTo(4000)
    await frame()

    const children = [...view.root.children]
    expect(children.length).toBeGreaterThan(2)
    expect(children[0].classList.contains("turn-gap")).toBe(true)
    expect(children[children.length - 1].classList.contains("turn-gap")).toBe(true)

    const inner = children.slice(1, -1)
    expect(inner.some((node) => node.classList.contains("turn-gap"))).toBe(false)
    expect(inner.every((node) => node.classList.contains("turn"))).toBe(true)
    expect(inner.length).toBe(view.root.querySelectorAll(".turn").length)

    // Aucune hauteur n'a jamais été mesurée ici : tous les tours valent l'estimation de repli.
    const total = turns.length * FALLBACK_HEIGHT
    const height = (node: Element) => Number.parseFloat((node as HTMLElement).style.height) || 0
    expect(height(children[0]) + inner.length * FALLBACK_HEIGHT + height(children[children.length - 1])).toBe(total)

    view.dispose()
  })
})

/**
 * `D-0010` — les deux fonctions qui portent la décision, **éprouvées sans navigateur**.
 *
 * Ce qui est mesuré ici est la forme de l'invariant, pas une capture : `start` ne recule jamais, `end`
 * n'avance jamais en arrière, et les trois hauteurs d'un intervalle (`before`, rendu, `after`) somment
 * exactement à la hauteur du fil. Un espaceur faux déplacerait le `scrollTop` ; une borne qui recule
 * démonterait un tour déjà affiché — c'est le défaut réfuté par l'utilisateur le 2026-11-21.
 */
describe("D-0010 — l'intervalle rendu ne recule jamais", () => {
  const heights = new Map<string, number>([
    ["a", 100],
    ["b", 200],
    ["c", 300],
  ])
  const ids = ["a", "b", "c"]

  test("turnOffsets donne les hauts cumulés et la hauteur du fil", () => {
    const { tops, total } = turnOffsets(ids, heights, FALLBACK_HEIGHT)
    expect([...tops]).toEqual([0, 100, 300])
    expect(total).toBe(600)
    // Un tour jamais mesuré prend l'estimation de repli, et rien d'autre.
    expect(turnOffsets(["a", "z"], heights, FALLBACK_HEIGHT).total).toBe(100 + FALLBACK_HEIGHT)
    expect([...(turnOffsets([], heights, FALLBACK_HEIGHT).tops ?? [])]).toEqual([])
  })

  test("l'union ne se referme pas quand on descend puis remonte", () => {
    // État initial de `TurnWindow` : aucune fenêtre vue.
    let kept = { start: Number.POSITIVE_INFINITY, end: -1 }
    kept = stickyRange(kept, { start: 0, end: 3 }, 80)
    expect(kept).toEqual({ start: 0, end: 3 })

    kept = stickyRange(kept, { start: 20, end: 32 }, 80)
    expect(kept.start).toBe(0) // descendre n'oublie pas le haut
    expect(kept.end).toBe(32)

    kept = stickyRange(kept, { start: 0, end: 3 }, 80)
    expect(kept).toEqual({ start: 0, end: 32 }) // remonter n'oublie pas le bas
  })

  test("les bornes ne peuvent que s'élargir, et jamais dépasser le fil", () => {
    let kept = { start: Number.POSITIVE_INFINITY, end: -1 }
    let previousEnd = -1
    let previousStart = Number.POSITIVE_INFINITY
    for (const next of [
      { start: 5, end: 9 },
      { start: 2, end: 4 },
      { start: 7, end: 12 },
      { start: 0, end: 1 },
      { start: 11, end: 40 },
    ]) {
      kept = stickyRange(kept, next, 20)
      expect(kept.start).toBeLessThanOrEqual(previousStart)
      expect(kept.end).toBeGreaterThanOrEqual(previousEnd)
      expect(kept.start).toBeGreaterThanOrEqual(0)
      expect(kept.end).toBeLessThanOrEqual(20)
      previousStart = kept.start
      previousEnd = kept.end
    }
    expect(kept).toEqual({ start: 0, end: 20 })
  })

  test("un fil qui rétrécit ramène les bornes dans le fil, sans inverser l'intervalle", () => {
    // Une session moins longue (changement de session, retour arrière) : aucune borne hors du fil.
    expect(stickyRange({ start: 2, end: 6 }, { start: 0, end: 1 }, 3)).toEqual({ start: 0, end: 3 })
    expect(stickyRange({ start: 4, end: 6 }, { start: 0, end: 0 }, 0)).toEqual({ start: 0, end: 0 })
  })

  test("before + rendu + after = total, pour tout intervalle atteint", () => {
    const measured = new Map<string, number>([
      ["0", 120],
      ["1", 80],
      ["2", 400],
      ["3", 60],
      ["4", 240],
      ["5", 100],
    ])
    const all = [...measured.keys()]
    const { tops, total } = turnOffsets(all, measured, FALLBACK_HEIGHT)
    const height = (index: number) => measured.get(all[index]) ?? FALLBACK_HEIGHT

    let kept = { start: Number.POSITIVE_INFINITY, end: -1 }
    for (const next of [
      { start: 0, end: 2 },
      { start: 3, end: 6 },
      { start: 1, end: 2 },
    ]) {
      kept = stickyRange(kept, next, all.length)
      const { start, end } = kept
      const before = tops[start] ?? total
      const after = end < tops.length ? Math.max(0, total - tops[end]) : 0
      let rendered = 0
      for (let index = start; index < end; index++) rendered += height(index)
      expect(before + rendered + after).toBe(total)
      // Aucun espaceur **à l'intérieur** : le rendu est contigu par construction.
      expect(end).toBeGreaterThan(start)
    }
  })
})

/**
 * `D-0009` M3 — l'animation est **par pas**, plus par session.
 *
 * Le défaut : `StepLine` comparait la clé de session à sa propre clé, si bien qu'un seul outil animait
 * quand deux tournaient. Trois invariants sont tenus ici, chacun réfutable : chaque pas `running` porte
 * son `.step-live` **sous une clé partagée** (la condition du défaut), un pas terminé n'en porte aucun,
 * et un pas resté `running` garde le sien même quand la session est au repos (D-0015 : l'état du pas est
 * la donnée, la vivacité de la session ne l'efface plus).
 */
describe("D-0009 M3 — chaque pas en cours porte son indicateur", () => {
  test("deux pas running et une session vivante : deux .step-live", () => {
    const parts = [
      toolPart("a", { state: "running", endedAt: undefined }),
      toolPart("b", { state: "running", endedAt: undefined }),
    ]
    const { root, dispose } = mount(turnOf(parts), "step:b")

    expect(root.querySelectorAll("details.step").length).toBe(2)
    const lines = [...root.querySelectorAll("details.step")]
    expect(lines[0].querySelector(".step-live")).not.toBeNull()
    expect(lines[1].querySelector(".step-live")).not.toBeNull()
    expect(root.querySelectorAll(".step-live").length).toBe(2)
    dispose()
  })

  test("un pas executed ne porte aucun indicateur", () => {
    const { root, dispose } = mount(turnOf([toolPart("a")]), "step:a")
    expect(root.querySelectorAll("details.step").length).toBe(1)
    expect(root.querySelectorAll(".step-live").length).toBe(0)
    dispose()
  })

  test("session au repos avec un pas resté running : le pas garde son indicateur (D-0015)", () => {
    const { root, dispose } = mount(
      turnOf([toolPart("a", { state: "running", endedAt: undefined })]),
      "",
    )
    // D-0015 : ce test affirmait `0`. La ligne affichait « running » sans la moindre animation, et
    // l'écran se contredisait ; le spinner suit désormais l'état du pas, pas la vivacité de session.
    expect(root.querySelectorAll(".step-live").length).toBe(1)
    dispose()
  })
})

/** Un tour utilisateur tel que la projection le produit : une demande, déjà envoyée. */
const userTurn = (): ThreadTurn => {
  const [turn] = threadTurns(
    [{ id: "u1", role: "user", parts: [{ kind: "text", id: "q1", text: "demande" }] }],
    3000,
  )
  if (!turn) throw new Error("fixture invalide : la projection a écarté le prompt")
  return turn
}

/**
 * `D-0009` M3, deuxième moitié : le prompt utilisateur retrouve son fondu d'entrée.
 *
 * La branche utilisateur de `Turn` ne consommait pas la fraîcheur : un prompt envoyé n'avait plus
 * `is-fresh`, donc plus `turn-in` depuis M1. Le contrôle négatif (contexte qui répond « déjà vu ») est
 * ce qui distingue « la classe est posée » de « la classe est posée à tort ».
 */
describe("D-0009 M3 — le prompt utilisateur est frais à sa première apparition", () => {
  test("un prompt neuf porte is-fresh", () => {
    const { root, dispose } = mount(userTurn())
    const prompt = root.querySelector("article.turn.is-user")
    expect(prompt).not.toBeNull()
    expect(prompt?.classList.contains("is-fresh")).toBe(true)
    dispose()
  })

  test("contrôle négatif — un prompt déjà vu ne porte pas is-fresh", () => {
    const root = document.createElement("div")
    document.body.appendChild(root)
    const dispose = render(
      () => (
        <freshnessContext.Provider value={{ turn: () => false, part: () => false }}>
          <Turn turn={userTurn()} />
        </freshnessContext.Provider>
      ),
      root,
    )
    const prompt = root.querySelector("article.turn.is-user")
    expect(prompt).not.toBeNull()
    expect(prompt?.classList.contains("is-fresh")).toBe(false)
    dispose()
    root.remove()
  })
})

/**
 * `D-0009` M3, troisième exigence : les durées passent par des **jetons de mouvement**.
 *
 * Une durée littérale dans une feuille d'écran ne se relit nulle part : elle ne se compare pas, ne se
 * change pas d'un coup, et `prefers-reduced-motion` peut la laisser passer. Le test relit les deux
 * feuilles, parce que jsdom n'applique aucune des deux.
 */
describe("D-0009 M3 — les durées passent par des jetons de mouvement", () => {
  const tokens = readFileSync(resolve(process.cwd(), "src/tokens.css"), "utf8")
  const thread = readFileSync(resolve(process.cwd(), "src/screens/thread/thread.css"), "utf8")

  test("tokens.css définit les jetons de mouvement, une seule fois", () => {
    expect(tokens).toContain("--motion-fast: 160ms;")
    // D-0015 : la durée propre aux lignes, plus longue que celle du tour qu'elles habitent.
    expect(tokens).toContain("--motion-line: 260ms;")
    expect(tokens).toContain("--motion-slow: 220ms;")
    expect(tokens).toContain("--ease-out: cubic-bezier(0.22, 1, 0.36, 1);")
  })

  test("turn-in et word-in lisent --motion-slow, line-in lit --motion-line, sans durée littérale", () => {
    // D-0015 : le tour se pose en 220 ms, chaque ligne entre en 260 ms — deux durées distinctes, donc
    // deux jetons distincts ; une ligne au rythme du tour ne se lisait pas individuellement.
    expect(thread).toContain("animation: turn-in var(--motion-slow) var(--ease-out) both;")
    expect(thread).toContain("animation: line-in var(--motion-line) var(--ease-out) both;")
    expect(thread).toContain("animation: word-in var(--motion-slow) var(--ease-out) both;")
    expect(thread).not.toMatch(/animation:\s*(turn|line)-in\s+160ms/)
    expect(thread).not.toMatch(/animation:\s*word-in\s+220ms/)
    // Les quatre blocs `prefers-reduced-motion` restent en place : aucun jeton ne les remplace.
    expect((thread.match(/@media \(prefers-reduced-motion/g) ?? []).length).toBe(4)
  })

  test("les fondus d entrée montent plus haut qu avant, en un geste par ligne (D-0015)", () => {
    // Le mouvement est relu dans les images clés : jsdom n'applique pas la feuille, donc une valeur
    // de `translateY` remise à 2 px ne casserait aucun test de comportement.
    const keyframes = (name: string) => {
      const start = thread.indexOf(`@keyframes ${name} {`)
      if (start < 0) throw new Error(`images clés absentes du CSS : ${name}`)
      return thread.slice(start, thread.indexOf("}", thread.indexOf("to {", start)))
    }
    expect(keyframes("line-in")).toContain("transform: translateY(6px)")
    expect(keyframes("turn-in")).toContain("transform: translateY(8px)")
  })
})

/**
 * `D-0011` — la fenêtre part de la **position réelle** et suit la **queue** du fil quand on est au fond.
 *
 * Le défaut mesuré : `TurnWindow` initialisait `scrollTop` et `viewport` à `0`. La première fenêtre
 * partait donc du haut du fil, la lecture du fond en faisait l'union `0 .. fond`, et le message envoyé
 * ensuite tombait hors de `window().end`. Son reste devenait un espaceur (`after` 4 433 px pour 20 373
 * de fil), le collage posait `scrollTop` au fond de cet espaceur : bas **vide**, aucun tour visible,
 * seul un reload réparait. Le défilement restait par ailleurs « collé » au fond sans que rien ne
 * recalcule l'intervalle — d'où le signal `sticky`.
 */
describe("D-0011 — la fenêtre part de la position réelle et suit la queue", () => {
  beforeAll(() => {
    const scope = globalThis as unknown as { ResizeObserver?: unknown }
    if (typeof scope.ResizeObserver !== "function") {
      scope.ResizeObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    }
  })

  /**
   * Un corps **déjà au fond avant le premier rendu** — la condition du défaut — et un fil que le test
   * peut allonger : c'est `props.turns` d'un fil vivant, pas une liste figée.
   *
   * Chaque tour vaut `FALLBACK_HEIGHT` (aucune mesure en jsdom), donc la géométrie est connue d'avance :
   * `scrollHeight` suit le fil, et le collage écrit `scrollTop = scrollHeight` quand il tourne.
   */
  const mountAt = (initial: readonly ThreadTurn[], position: number) => {
    const [turns, setTurns] = createSignal<readonly ThreadTurn[]>(initial)
    const body = document.createElement("div")
    document.body.appendChild(body)
    const root = document.createElement("div")
    body.appendChild(root)

    let scroll = position
    Object.defineProperty(body, "scrollTop", {
      configurable: true,
      get: () => scroll,
      set: (value: number) => {
        scroll = value
      },
    })
    Object.defineProperty(body, "clientHeight", { configurable: true, get: () => VIEWPORT })
    Object.defineProperty(body, "scrollHeight", {
      configurable: true,
      get: () => turns().length * FALLBACK_HEIGHT,
    })

    const dispose = render(() => <TurnWindow turns={turns()} body={() => body} />, root)
    return {
      root,
      get scrollTop() {
        return scroll
      },
      /** Un **geste** : le collage se relâche (`wheel`), comme une remontée de l'utilisateur. */
      leave: (value: number) => {
        scroll = value
        body.dispatchEvent(new Event("scroll"))
        body.dispatchEvent(new Event("wheel"))
      },
      /** Un défilement sans geste : seule la position décide, donc le collage peut se rétablir. */
      scrollTo: (value: number) => {
        scroll = value
        body.dispatchEvent(new Event("scroll"))
      },
      setTurns,
      dispose: () => {
        dispose()
        body.remove()
      },
    }
  }

  const renderedIds = (root: HTMLElement) =>
    [...root.querySelectorAll<HTMLElement>(".turn")].map((node) => node.dataset.turnId ?? "")

  test("au fond dès l'ouverture, un message ajouté est rendu, sans espaceur dessous", async () => {
    const turns = manyTurns(40) // 80 tours : une demande et sa réponse par échange
    const bottom = turns.length * FALLBACK_HEIGHT - VIEWPORT
    const view = mountAt(turns, bottom)
    await frame()

    const initial = renderedIds(view.root)
    // La fenêtre part de la position réelle : au fond, elle ne remonte pas jusqu'au premier tour. C'est
    // l'union `0 .. fond` qui rendait tout le fil et faisait tomber le message envoyé hors de la fenêtre.
    expect(initial.length).toBeGreaterThan(0)
    expect(initial.length).toBeLessThan(turns.length)
    expect(initial).not.toContain("u0")

    // Le message part du fond : cinq échanges (1 600 px) arrivent en queue — plus que la marge d'overscan.
    view.setTurns(manyTurns(45))
    await frame()

    // Le prompt porte `data-turn-id` depuis D-0011 : sans lui il n'était même pas mesuré.
    const prompt = view.root.querySelector<HTMLElement>('[data-turn-id="u44"]')
    expect(prompt).not.toBeNull()
    expect(prompt?.getAttribute("data-role")).toBe("user")
    expect(view.root.querySelector('[data-turn-id="m44"]')).not.toBeNull()

    // `after` vaut 0 : le bas du fil est le dernier tour, pas du vide.
    const last = [...view.root.children].at(-1) as HTMLElement
    expect(last.classList.contains("turn-gap")).toBe(true)
    expect(Number.parseFloat(last.style.height) || 0).toBe(0)

    // Et rien de ce qui était rendu n'a été démonté (D-0010).
    for (const id of initial) expect(view.root.querySelector(`[data-turn-id="${id}"]`)).not.toBeNull()

    // Remonter puis redescendre : le compte ne diminue jamais.
    view.leave(0)
    await frame()
    const atTop = renderedIds(view.root).length
    expect(atTop).toBeGreaterThanOrEqual(initial.length)
    view.scrollTo(90 * FALLBACK_HEIGHT - VIEWPORT)
    await frame()
    expect(renderedIds(view.root).length).toBeGreaterThanOrEqual(atTop)

    view.dispose()
  })

  /**
   * `D-0011` porte 1 — le reload d'un fil long ouvert en bas rendait **tout** le fil (`16/16`).
   *
   * Chaîne mesurée : à la construction le corps n'a pas encore de contenu (`scrollHeight` 0), donc
   * `nearBottomAt` le lit comme « au fond » ; `tailRange` étend `end` à `count`, la fenêtre du début est
   * retenue, et la position réelle (`3017`, dernier pixel) ne la réinitialise plus. La fenêtre doit donc
   * partir du fond **atteint**, pas de `0`.
   */
  test("un corps sans contenu mesuré à la construction part du fond atteint, pas de 0", async () => {
    const turns = manyTurns(20) // 40 tours : 20 échanges
    const body = document.createElement("div")
    document.body.appendChild(body)
    const root = document.createElement("div")
    body.appendChild(root)

    let laidOut = false
    let scroll = 0
    Object.defineProperty(body, "scrollTop", {
      configurable: true,
      get: () => scroll,
      set: (value: number) => {
        scroll = value
      },
    })
    Object.defineProperty(body, "clientHeight", { configurable: true, get: () => VIEWPORT })
    Object.defineProperty(body, "scrollHeight", {
      configurable: true,
      get: () => (laidOut ? turns.length * FALLBACK_HEIGHT : 0),
    })

    const dispose = render(() => <TurnWindow turns={turns} body={() => body} />, root)

    // Le contenu arrive et se met en page, la vue se pose au fond : c'est ce que le reload produit.
    laidOut = true
    scroll = turns.length * FALLBACK_HEIGHT - VIEWPORT
    body.dispatchEvent(new Event("scroll"))
    await frame()

    const ids = renderedIds(root)
    expect(ids.length).toBeGreaterThan(0)
    expect(ids.length).toBeLessThan(turns.length)
    // Le début du fil n'est pas rendu : la fenêtre part du fond, pas de l'union `0 .. fond`.
    expect(ids).not.toContain("u0")
    expect(root.querySelector('[data-turn-id="u0"]')).toBeNull()

    dispose()
    body.remove()
  })

  test("contrôle négatif — sans extension de queue, le tour ajouté reste derrière un espaceur", () => {
    const ids = Array.from({ length: 82 }, (_, index) => `t${index}`)
    const { tops, total } = turnOffsets(ids, new Map(), FALLBACK_HEIGHT)
    // L'intervalle atteint avant l'envoi, calculé depuis le fond : il s'arrête près de la fin, jamais à
    // elle — c'est exactement l'état d'où part le défaut.
    const kept = { start: 46, end: 57 }
    const seen = { start: 46, end: 57 }

    const without = stickyRange(kept, seen, ids.length)
    expect(without.end).toBe(57) // le tour neuf n'est pas rendu…
    expect(total - tops[without.end]).toBeGreaterThan(0) // … et son reste devient un espaceur

    const withTail = tailRange(kept, seen, ids.length, true)
    expect(withTail).toEqual({ start: 46, end: ids.length })
    expect(withTail.end).toBe(ids.length) // donc `after` vaut 0

    // Non collé, rien n'est ajouté sous les yeux d'un lecteur au milieu du fil.
    expect(tailRange(kept, seen, ids.length, false)).toEqual(kept)
  })
})
