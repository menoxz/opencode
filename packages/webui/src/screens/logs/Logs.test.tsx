import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { afterEach, describe, expect, test } from "vitest"
import { createSignal } from "solid-js"
import { render } from "solid-js/web"
import { Logs } from "./Logs"
import type { LogInput } from "./model"

/**
 * La vue `Logs` sous jsdom (ADR-017 §H L2, D-0023).
 *
 * Ce qui se vérifie ici est **le geste**, pas une route : l'ordre de lecture (ancien → récent), le
 * compte de lignes visibles, le filtre `Significant`/`All`, et le contrat de suivi — `Follow` colle au
 * bas, remonter fige, un nouvel événement en pause ne déplace pas la lecture.
 *
 * jsdom ne calcule aucune mise en page : `scrollHeight`/`clientHeight` sont posés par un accesseur, et
 * `scrollTop` reste une vraie propriété inscriptible — c'est la valeur **écrite** par l'écran qui est
 * jugée, pas un rendu (même procédé que `thread/thread-ui.test.tsx`).
 */

const flush = () => new Promise<void>((resolve) => queueMicrotask(resolve))

/** 10 deltas + 2 événements significatifs : le cas de la décision, 2 en `Significant`, 12 en `All`. */
function journal(): LogInput[] {
  return [
    ...Array.from({ length: 10 }, (_, index) => ({
      seq: index + 1,
      at: 1000 + index,
      type: "delta",
      event: { delta: `chunk ${index + 1}` },
    })),
    { seq: 11, at: 1011, type: "message", event: { role: "assistant", id: "m11", text: "hello" } },
    { seq: 12, at: 1012, type: "message", event: { role: "user", id: "m12", text: "world" } },
  ]
}

let dispose: (() => void) | undefined
afterEach(() => {
  dispose?.()
  dispose = undefined
  document.body.innerHTML = ""
})

function mount(entries: LogInput[]) {
  const root = document.createElement("div")
  root.style.height = "600px"
  document.body.append(root)
  const [source, setSource] = createSignal<readonly LogInput[]>(entries)
  dispose = render(() => <Logs entries={source()} />, root)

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

describe("Logs — l'en-tête", () => {
  test("le titre, le compte visible et les deux contrôles sont montés", () => {
    const { root } = mount(journal())
    const head = root.querySelector(".logs-head") as HTMLElement
    expect(head).not.toBeNull()
    expect(head.querySelector(".logs-title")?.textContent).toBe("Events")
    expect(head.querySelector(".logs-count")?.textContent).toBe("2")
    const filter = head.querySelector(".logs-filter") as HTMLButtonElement
    const follow = head.querySelector(".logs-follow") as HTMLButtonElement
    expect(filter.textContent).toBe("Significant")
    expect(filter.getAttribute("aria-pressed")).toBe("false")
    expect(follow.textContent).toBe("Follow")
    expect(follow.getAttribute("aria-pressed")).toBe("true")
  })

  test("All montre les douze lignes, dans l ordre ancien vers recent", () => {
    const { root } = mount(journal())
    const filter = root.querySelector(".logs-filter") as HTMLButtonElement
    filter.click()

    const rows = [...root.querySelectorAll(".logs-row")]
    expect(rows).toHaveLength(12)
    expect(rows.map((row) => row.getAttribute("data-seq"))).toEqual(
      Array.from({ length: 12 }, (_, index) => String(index + 1)),
    )
    expect(filter.getAttribute("aria-pressed")).toBe("true")
    expect(root.querySelector(".logs-count")?.textContent).toBe("12")
  })

  test("la rangee fermee ne montre aucun JSON", () => {
    const { root } = mount(journal())
    for (const row of root.querySelectorAll(".logs-row")) {
      const head = row.querySelector(".logs-row-head") as HTMLElement
      expect(head.textContent ?? "").not.toContain("{")
      expect(head.textContent ?? "").not.toContain('"')
      expect(row.hasAttribute("open")).toBe(false)
    }
  })

  test("sans evenement, le journal le dit et ne laisse aucun controle inerte", () => {
    const { root } = mount([])
    expect(root.querySelector(".logs-empty")?.textContent).toBe("No events yet")
    expect(root.querySelector(".logs-head")).toBeNull()
    expect(root.querySelector(".logs-filter")).toBeNull()
  })
})

describe("Logs — le suivi du bas", () => {
  test("Follow colle au bas a l ouverture", async () => {
    const { scrollTop } = mount(journal())
    await flush()
    expect(scrollTop()).toBe(2000)
  })

  test("remonter fige : Paused, et un nouvel evenement ne deplace plus la lecture", async () => {
    const { root, surface, setSource, scrollTop } = mount(journal())
    await flush()

    // L'utilisateur remonte : le journal n'est plus au bas.
    surface.scrollTop = 0
    surface.dispatchEvent(new Event("scroll"))
    const follow = root.querySelector(".logs-follow") as HTMLButtonElement
    expect(follow.textContent).toBe("Paused")
    expect(follow.getAttribute("aria-pressed")).toBe("false")

    // Un événement arrive : il s'ajoute en bas, la lecture ne bouge pas.
    setSource([...journal(), { seq: 13, at: 1013, type: "message", event: { role: "user", id: "m13" } }])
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
    const { root, surface, scrollTop } = mount(journal())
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
    const { root, surface, setSource, scrollTop } = mount(journal())
    await flush()
    const follow = root.querySelector(".logs-follow") as HTMLButtonElement
    expect(follow.textContent).toBe("Follow")
    expect(follow.getAttribute("aria-pressed")).toBe("true")

    // Le geste que le défaut F-1122-01 rendait impossible : cliquer pour **figer**.
    follow.click()
    await flush()
    expect(follow.textContent).toBe("Paused")
    expect(follow.getAttribute("aria-pressed")).toBe("false")

    setSource([...journal(), { seq: 13, at: 1013, type: "message", event: { role: "user", id: "m13" } }])
    await flush()
    expect(scrollTop()).toBe(2000)
    expect(root.querySelectorAll(".logs-row")).toHaveLength(3)

    // Remonté dans le flux, c'est le bouton qui recolle au bas — `scrollHeight` est la cible.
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
 * colonne, et c'est le journal qui porte le défilement, pas la page.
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

describe("Logs — la structure du defilement (CSS)", () => {
  const sheet = (path: string) => rules(readFileSync(resolve(process.cwd(), path), "utf8"))

  test("la scene est une colonne et le journal y prend la hauteur, pas la page", () => {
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

  test("le journal est le conteneur qui defile", () => {
    const journal = sheet("src/screens/logs/logs.css").find((rule) => rule.selector === ".logs")
    expect(journal?.body).toContain("flex: 1 1 auto")
    expect(journal?.body).toContain("min-height: 0")
    expect(journal?.body).toContain("overflow-y: auto")
  })
})
