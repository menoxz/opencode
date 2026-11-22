import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { afterEach, describe, expect, test, vi } from "vitest"
import { createSignal } from "solid-js"
import { render } from "solid-js/web"
import { threadTurns, type ThreadTurn } from "../../domain/thread"
import { Logs } from "./Logs"

/**
 * La vue `Audit` sous jsdom (D-0025).
 *
 * Ce qui se vérifie ici est **le geste**, pas une route : ce que l'en-tête montre, le filtre
 * `Actions`/`All`, les identifiants portés par la rangée, la copie d'un identifiant, et le contrat de
 * suivi — `Follow` colle au bas, remonter fige, une nouvelle ligne en pause ne déplace pas la lecture.
 *
 * jsdom ne calcule aucune mise en page : `scrollHeight`/`clientHeight` sont posés par un accesseur, et
 * `scrollTop` reste une vraie propriété inscriptible — c'est la valeur **écrite** par l'écran qui est
 * jugée, pas un rendu (même procédé que `thread/thread-ui.test.tsx`).
 */

const flush = () => new Promise<void>((resolve) => queueMicrotask(resolve))

const bash = {
  kind: "step" as const,
  id: "prt_1",
  callID: "call_1",
  tool: "bash",
  state: "executed" as const,
  title: "npm test",
  input: "npm test",
  output: "1 passed",
  startedAt: 1000,
  endedAt: 1600,
}

/**
 * Une session de référence : une action, un raisonnement, un texte. Deux lignes sous `Actions`,
 * trois sous `All` — c'est le cas de la décision, et il ne dépend d'aucun événement de transport.
 */
function session(): ThreadTurn[] {
  return threadTurns(
    [
      {
        id: "msg_1",
        role: "assistant",
        parts: [bash, { kind: "reasoning", id: "prt_2", text: "je reflechis" }, { kind: "text", id: "prt_3", text: "voila" }],
      },
    ],
    2200,
  )
}

/** Une ligne de plus, pour éprouver le suivi : une seconde action, arrivée après coup. */
function extra(): ThreadTurn[] {
  return threadTurns(
    [
      {
        id: "msg_2",
        role: "assistant",
        parts: [{ ...bash, id: "prt_2b", callID: "call_2", startedAt: 1700, endedAt: 1900 }],
        completed: 1900,
        created: 1700,
      },
    ],
    2200,
  )
}

let dispose: (() => void) | undefined
afterEach(() => {
  dispose?.()
  dispose = undefined
  document.body.innerHTML = ""
})

function mount(turns: ThreadTurn[]) {
  const root = document.createElement("div")
  root.style.height = "600px"
  document.body.append(root)
  const [source, setSource] = createSignal<readonly ThreadTurn[]>(turns)
  dispose = render(() => <Logs turns={source()} />, root)

  const surface = root.querySelector(".logs") as HTMLElement
  expect(surface).not.toBeNull()
  let written = 0
  Object.defineProperty(surface, "scrollHeight", { configurable: true, get: () => 2000 })
  Object.defineProperty(surface, "clientHeight", { configurable: true, get: () => 600 })
  Object.defineProperty(surface, "scrollTop", {
    configurable: true,
    get: () => written,
    set: (value: number) => {
      written = value
    },
  })
  return { root, surface, setSource, scrollTop: () => written }
}

describe("Audit — l'en-tête", () => {
  test("le titre, le compte visible et les deux contrôles sont montés", () => {
    const { root } = mount(session())
    const head = root.querySelector(".logs-head") as HTMLElement
    expect(head).not.toBeNull()
    expect(head.querySelector(".logs-title")?.textContent).toBe("Audit")
    // Deux lignes sous `Actions` : le pas et le raisonnement. Le texte est derrière `All`.
    expect(head.querySelector(".logs-count")?.textContent).toBe("2")
    const filter = head.querySelector(".logs-filter") as HTMLButtonElement
    const follow = head.querySelector(".logs-follow") as HTMLButtonElement
    expect(filter.textContent).toBe("Actions")
    expect(filter.getAttribute("aria-pressed")).toBe("false")
    expect(follow.textContent).toBe("Follow")
    expect(follow.getAttribute("aria-pressed")).toBe("true")
  })

  test("All ajoute le texte : trois lignes, dans l ordre du serveur", () => {
    const { root } = mount(session())
    const filter = root.querySelector(".logs-filter") as HTMLButtonElement
    filter.click()

    const rows = [...root.querySelectorAll(".logs-row")]
    expect(rows).toHaveLength(3)
    expect(rows.map((row) => row.getAttribute("data-kind"))).toEqual(["step", "reasoning", "text"])
    expect(rows[2].querySelector(".logs-row-label")?.textContent).toBe("Assistant text")
    expect(filter.getAttribute("aria-pressed")).toBe("true")
    expect(root.querySelector(".logs-count")?.textContent).toBe("3")
  })

  test("la rangee porte les identifiants du serveur, dans l ordre call puis part puis message", () => {
    const { root } = mount(session())
    const row = root.querySelector(".logs-row") as HTMLElement
    expect(row.getAttribute("data-call")).toBe("call_1")
    expect(row.getAttribute("data-part")).toBe("prt_1")
    expect(row.getAttribute("data-message")).toBe("msg_1")
    expect(row.textContent).toContain("call_1 · prt_1 · msg_1")
    // Le raisonnement n'a pas d'appel : aucun attribut vide n'est fabriqué.
    const reasoning = root.querySelectorAll(".logs-row")[1]
    expect(reasoning.hasAttribute("data-call")).toBe(false)
    expect(reasoning.getAttribute("data-part")).toBe("prt_2")
  })

  test("Copy met les identifiants dans le presse-papiers", async () => {
    const spy = vi.fn().mockResolvedValue(undefined)
    const before = Object.getOwnPropertyDescriptor(navigator, "clipboard")
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: spy } })
    try {
      const { root } = mount(session())
      const copy = root.querySelector(".logs-row-copy") as HTMLButtonElement
      expect(copy.textContent).toBe("Copy")
      copy.click()
      await flush()
      expect(spy).toHaveBeenCalledWith("call_1 · prt_1 · msg_1")
    } finally {
      if (before) Object.defineProperty(navigator, "clipboard", before)
      else delete (navigator as { clipboard?: unknown }).clipboard
    }
  })

  test("sans aucun tour, la piste le dit et ne laisse aucun controle inerte", () => {
    const { root } = mount([])
    expect(root.querySelector(".logs-empty")?.textContent).toBe("No actions yet")
    expect(root.querySelector(".logs-head")).toBeNull()
    expect(root.querySelector(".logs-filter")).toBeNull()
  })
})

describe("Audit — le suivi du bas", () => {
  test("Follow colle au bas a l ouverture", async () => {
    const { scrollTop } = mount(session())
    await flush()
    expect(scrollTop()).toBe(2000)
  })

  test("remonter fige : Paused, et une nouvelle ligne ne deplace plus la lecture", async () => {
    const { root, surface, setSource, scrollTop } = mount(session())
    await flush()

    // L'utilisateur remonte : la piste n'est plus au bas.
    surface.scrollTop = 0
    surface.dispatchEvent(new Event("scroll"))
    const follow = root.querySelector(".logs-follow") as HTMLButtonElement
    expect(follow.textContent).toBe("Paused")
    expect(follow.getAttribute("aria-pressed")).toBe("false")

    // Une action arrive : elle s'ajoute en bas, la lecture ne bouge pas.
    setSource([...session(), ...extra()])
    await flush()
    expect(scrollTop()).toBe(0)
    expect(root.querySelectorAll(".logs-row")).toHaveLength(3)

    // Seul le bouton recolle — un simple défilement vers le bas ne repasse pas en Follow.
    follow.click()
    await flush()
    expect(follow.textContent).toBe("Follow")
    expect(follow.getAttribute("aria-pressed")).toBe("true")
    expect(scrollTop()).toBe(2000)
  })

  test("un defilement vers le bas ne reactive pas le suivi tout seul", async () => {
    const { root, surface, scrollTop } = mount(session())
    await flush()
    surface.scrollTop = 0
    surface.dispatchEvent(new Event("scroll"))
    expect((root.querySelector(".logs-follow") as HTMLButtonElement).textContent).toBe("Paused")

    // Retour au bas à la main : la position est en bas, mais `Follow` reste faux (le bouton décide).
    surface.scrollTop = 1400
    surface.dispatchEvent(new Event("scroll"))
    expect((root.querySelector(".logs-follow") as HTMLButtonElement).textContent).toBe("Paused")
    expect(scrollTop()).toBe(1400)
  })

  test("le bouton bascule : Follow fige, Paused recolle", async () => {
    const { root, surface, setSource, scrollTop } = mount(session())
    await flush()
    const follow = root.querySelector(".logs-follow") as HTMLButtonElement
    expect(follow.textContent).toBe("Follow")
    expect(follow.getAttribute("aria-pressed")).toBe("true")

    // Le geste que le défaut F-1122-01 rendait impossible : cliquer pour **figer**.
    follow.click()
    await flush()
    expect(follow.textContent).toBe("Paused")
    expect(follow.getAttribute("aria-pressed")).toBe("false")

    setSource([...session(), ...extra()])
    await flush()
    expect(scrollTop()).toBe(2000)
    expect(root.querySelectorAll(".logs-row")).toHaveLength(3)

    // Remonté dans la piste, c'est le bouton qui recolle au bas — `scrollHeight` est la cible.
    surface.scrollTop = 300
    follow.click()
    await flush()
    expect(follow.textContent).toBe("Follow")
    expect(follow.getAttribute("aria-pressed")).toBe("true")
    expect(scrollTop()).toBe(2000)
  })
})

/**
 * La structure du défilement, lue dans les feuilles (F-1122-01). jsdom ne calcule aucune hauteur : ce
 * qu'il ne peut pas prouver par le calcul, il le prouve par la règle qui le décide — la scène est une
 * colonne, et c'est la piste qui porte le défilement, pas la page.
 */
function withoutComments(css: string) {
  return css.replace(/\/\*[\s\S]*?\*\//g, "")
}

/** Les règles de premier niveau : `{ sélecteur, corps }`, blocs `@media` compris comme un tout. */
function rules(css: string) {
  const source = withoutComments(css)
  const out: { selector: string; body: string }[] = []
  let depth = 0
  let prelude = 0
  let body = -1
  for (let index = 0; index < source.length; index++) {
    if (source[index] === "{") {
      if (depth === 0) body = index + 1
      depth++
    } else if (source[index] === "}") {
      depth--
      if (depth === 0 && body >= 0) {
        out.push({ selector: source.slice(prelude, body - 1).trim(), body: source.slice(body, index) })
        body = -1
        prelude = index + 1
      }
    }
  }
  return out
}

describe("Audit — la structure du defilement (CSS)", () => {
  const sheet = (path: string) => rules(readFileSync(resolve(process.cwd(), path), "utf8"))

  test("la scene est une colonne et la piste y prend la hauteur, pas la page", () => {
    const thread = sheet("src/screens/thread/thread.css")
    const stage = thread.find((rule) => rule.selector === ".thread-stage")
    expect(stage?.body).toContain("flex-direction: column")

    // La hauteur de `.logs` vient de la scène : `thread.css` ne nomme aucune classe d'un autre écran.
    const filling = thread.find((rule) => rule.selector.startsWith(".thread-stage >"))
    expect(filling?.body).toContain("height: 100%")
    expect(filling?.body).toContain("min-height: 0")

    const body = thread.find((rule) => rule.selector === ".thread-body")
    expect(body?.body).toContain("flex: 1 1 auto")
    expect(body?.body).toContain("min-height: 0")
    expect(body?.body).toContain("overflow-y: auto")
  })

  test("la piste est le conteneur qui defile", () => {
    const journal = sheet("src/screens/logs/logs.css").find((rule) => rule.selector === ".logs")
    expect(journal?.body).toContain("flex: 1 1 auto")
    expect(journal?.body).toContain("min-height: 0")
    expect(journal?.body).toContain("overflow-y: auto")
  })
})
