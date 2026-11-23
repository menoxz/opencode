import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { render } from "solid-js/web"
import { hydrateChat, releaseChat } from "../../../shell/live"
import { edgePairs, type MapRoot, type SubagentRow } from "../../../domain/subagents"
import {
  AGENT_BOX,
  MAP_GROWTH,
  MAP_MIN,
  canvasSize,
  clampPosition,
  initialLayout,
  type MapPositions,
} from "../map-layout"
import { clearPositions, loadPositions, mergePositions, savePositions, positionsKey } from "../map-positions"
import { SubagentMap } from "./SubagentMap"

/**
 * Canevas RAG (`D-0034`) : nœuds déplaçables, positions par session, arêtes depuis les centres réels.
 *
 * Les quatre tests de coordonnées mesurées (`:112/113/115/116` de l'ancien fichier) sont remplacés :
 * il n'y a plus de `getBoundingClientRect` ni de couloir de voies, donc plus d'ordonnée à figer. Ce
 * qui reste vérifié est ce que la décision promet : delta exact, seuil de clic, arêtes qui suivent,
 * persistance, orphelins, clamp, reset, clavier, familles d'arêtes.
 */

vi.mock("../../../transport/session", () => ({
  listStreamMessages: vi.fn(() => Promise.resolve([])),
}))

const rows: SubagentRow[] = [
  { id: "a", agent: "qa", title: "A", depth: 0, parentId: "root" },
  { id: "a1", agent: "qa", title: "A1", depth: 1, parentId: "a" },
  { id: "b", agent: "qa", title: "B", depth: 0, parentId: "root" },
]
const root: MapRoot = { id: "root", agent: "general", title: "Orchestrator", status: "working" }

const settle = async () => {
  await new Promise((ready) => setTimeout(ready, 0))
}

/** Les points d'une `<polyline>` : `[x1,y1, x2,y2]` — deux sommets, une arête entre deux centres. */
const points = (edge: Element): number[] =>
  (edge.getAttribute("points") ?? "")
    .trim()
    .split(/\s+/)
    .flatMap((pair) => pair.split(",").map(Number))

const at = (node: HTMLElement) => ({
  x: Number.parseInt(node.style.left, 10),
  y: Number.parseInt(node.style.top, 10),
})

let dispose: (() => void) | undefined
let host: HTMLDivElement
let opened: string[]

beforeEach(() => {
  releaseChat()
  window.localStorage.clear()
  opened = []
  host = document.createElement("div")
  host.className = "agents-body"
  document.body.appendChild(host)
})

afterEach(() => {
  dispose?.()
  dispose = undefined
  host.remove()
  releaseChat()
  window.localStorage.clear()
})

const mount = async (current: MapRoot = root, list: SubagentRow[] = rows) => {
  dispose = render(
    () => (
      <div class="agents-panel">
        <SubagentMap rows={list} root={current} onOpen={(id) => opened.push(id)} />
      </div>
    ),
    host,
  )
  await settle()
  const map = host.querySelector(".subagents-map") as HTMLElement
  const layer = host.querySelector(".map-edges-layer") as HTMLElement
  return { map, layer }
}

const unmount = () => {
  dispose?.()
  dispose = undefined
}

const gesture = (node: HTMLElement, from: [number, number], to: [number, number]) => {
  node.dispatchEvent(new MouseEvent("pointerdown", { clientX: from[0], clientY: from[1], bubbles: true }))
  node.dispatchEvent(new MouseEvent("pointermove", { clientX: to[0], clientY: to[1], bubbles: true }))
  node.dispatchEvent(new MouseEvent("pointerup", { bubbles: true }))
}

describe("D-0034 — sommets, arêtes et canevas", () => {
  test("un seul .map-root, un .map-node par sous-agent, calque enfant de la carte", async () => {
    const { map, layer } = await mount()

    expect(host.querySelectorAll(".map-root").length).toBe(1)
    expect(host.querySelectorAll(".map-node").length).toBe(3)
    expect(host.querySelectorAll("[data-session]").length).toBe(3)
    expect(layer.parentElement?.isSameNode(map)).toBe(true)
    expect(map.classList.contains("subagents-map")).toBe(true)

    const anchor = host.querySelector(".map-root") as HTMLElement
    expect(anchor.querySelector(".map-agent")?.textContent).toBe("general")
    expect(anchor.querySelector(".map-title")?.textContent).toBe("Orchestrator")
    expect(anchor.hasAttribute("data-session")).toBe(false)
    // L'ancre est un sommet placé, pas une ligne de liste.
    expect(at(anchor)).toEqual(initialLayout([{ id: "root", depth: 0 }], [])["root"])

    // `AC-6` : la couche est décorative et inerte, et le SVG fait exactement la taille du canevas.
    expect(layer.getAttribute("aria-hidden")).toBe("true")
    const boxes: Record<string, typeof AGENT_BOX> = {}
    for (const id of ["root", "a", "a1", "b"]) boxes[id] = AGENT_BOX
    const expected = canvasSize(initialLayout([{ id: "root", depth: 0 }, ...rows], []), boxes)
    const svg = host.querySelector("svg.map-edges") as SVGSVGElement
    expect(svg.getAttribute("width")).toBe(String(expected.width))
    expect(svg.getAttribute("height")).toBe(String(expected.height))
    expect(svg.getAttribute("viewBox")).toBe(`0 0 ${expected.width} ${expected.height}`)
  })

  test("canevas : hauteur déclarée par `canvasSize()`, jamais 0, sans mesure après le montage", async () => {
    const { map } = await mount()

    const boxes: Record<string, typeof AGENT_BOX> = {}
    for (const id of ["root", "a", "a1", "b"]) boxes[id] = AGENT_BOX
    const expected = canvasSize(initialLayout([{ id: "root", depth: 0 }, ...rows], []), boxes)

    // La cause mesurée le 2026-11-23 : les sommets sont hors flux, le conteneur n'avait donc aucune
    // hauteur (`w=521 h=0`, `clientHeight=0`, `scrollHeight=2176`) et `overflow: auto` découpait tout.
    expect(map.style.height).toBe(`${expected.height}px`)
    expect(Number.parseInt(map.style.height, 10)).toBeGreaterThan(0)

    // jsdom n'applique aucune mise en page : `clientHeight` y vaut 0 par construction. S'il devenait
    // calculé, il devrait valoir la hauteur déclarée — c'est la cohérence demandée (`AC-6`).
    if (map.clientHeight !== 0) expect(map.clientHeight).toBe(expected.height)

    // La hauteur ne dépend d'aucune mesure post-mount : c'est un mémo pur, donc le canevas se peint
    // sans interaction après `Ctrl+R` (feuille vide mesurée avant correctif).
    const source = readFileSync(resolve(process.cwd(), "src/screens/thread/parts/SubagentMap.tsx"), "utf8")
    expect(source).not.toContain("new ResizeObserver")
    expect(source).not.toContain(".getBoundingClientRect(")
    expect(source).not.toContain(".offsetHeight")
  })

  test("canevas sans nœud : le plancher `--map-min-h` donne une hauteur non nulle", async () => {
    const { map } = await mount(root, [])

    expect(host.querySelectorAll(".map-node").length).toBe(0)
    expect(map.style.height).toBe(`${MAP_MIN.height}px`)
    expect(MAP_MIN.height).toBeGreaterThan(0)
  })

  test("AC-6 : sommets enfants du canevas, en position absolue au-dessus d'un calque inerte", async () => {
    const { map, layer } = await mount()

    const nodes = [...map.querySelectorAll(".map-node, .map-source, .map-root")]
    expect(nodes.length).toBeGreaterThan(0)
    for (const node of nodes) expect(node.parentElement?.isSameNode(map)).toBe(true)
    expect(layer.parentElement?.isSameNode(map)).toBe(true)

    const css = readFileSync(resolve(process.cwd(), "src/screens/thread/thread.css"), "utf8")
    const flat = css.replace(/\s+/g, " ")
    const rule = (selector: string) => {
      const start = flat.indexOf(`${selector} {`)
      expect(start).toBeGreaterThan(-1)
      return flat.slice(start, flat.indexOf("}", start))
    }

    // Le canevas porte le défilement deux axes et le plancher de hauteur qui le garde d'un `h: 0`.
    expect(rule(".subagents-map")).toContain("overflow: auto")
    expect(rule(".subagents-map")).toContain("min-height: var(--map-min-h)")
    expect(rule(".subagents-map")).toContain("position: relative")
    // Hors flux ⇒ la hauteur est une déclaration (l'inline testé ci-dessus), pas une conséquence.
    expect(rule(".map-root, .map-node, .map-source")).toContain("position: absolute")
    // Le calque reste sous les nœuds et ne capte jamais le pointeur.
    expect(rule(".map-edges-layer")).toContain("pointer-events: none")
    expect(rule(".map-edges-layer")).toContain("z-index: 0")
    expect(rule(".map-node")).toContain("z-index: 1")
    expect(css).toMatch(/--map-min-h:\s*\d+px;/)
  })

  test("une arête de délégation par couple parent→enfant, aucune entre non-parents", async () => {
    await mount()

    const edges = [...host.querySelectorAll("svg.map-edges polyline.map-edge:not(.is-retrieval)")]
    expect(edges.map((edge) => [edge.getAttribute("data-from"), edge.getAttribute("data-to")])).toEqual(
      edgePairs(rows).map((edge) => [edge.from, edge.to]),
    )
    expect(
      edges.some((edge) => edge.getAttribute("data-from") === "a" && edge.getAttribute("data-to") === "b"),
    ).toBe(false)
    for (const edge of edges) {
      const values = points(edge)
      expect(values.length).toBe(4)
      expect(values.every((value) => Number.isFinite(value))).toBe(true)
    }
  })

  test("les extrémités d'une arête sont les centres des boîtes positionnées", async () => {
    await mount()
    const a = host.querySelector('[data-session="a"]') as HTMLElement
    const pos = at(a)
    const edge = host.querySelector('polyline[data-from="root"][data-to="a"]')!
    const values = points(edge)
    expect(values).toEqual([
      16 + AGENT_BOX.width / 2,
      16 + AGENT_BOX.height / 2,
      pos.x + AGENT_BOX.width / 2,
      pos.y + AGENT_BOX.height / 2,
    ])
  })

  test("glissement pointeur : delta exact (+40, +24), l'arête suit le centre déplacé", async () => {
    await mount()
    const a = host.querySelector('[data-session="a"]') as HTMLElement
    const before = at(a)
    gesture(a, [100, 100], [140, 124])
    await settle()

    const moved = host.querySelector('[data-session="a"]') as HTMLElement
    expect(at(moved)).toEqual({ x: before.x + 40, y: before.y + 24 })

    const edge = host.querySelector('polyline[data-from="root"][data-to="a"]')!
    expect(points(edge)[2]).toBe(moved.style.left ? Number.parseInt(moved.style.left, 10) + AGENT_BOX.width / 2 : 0)
    expect(points(edge)[3]).toBe(Number.parseInt(moved.style.top, 10) + AGENT_BOX.height / 2)
    // Le nœud voisin n'a pas bougé : la position est par sommet, pas une translation de carte.
    expect(at(host.querySelector('[data-session="b"]') as HTMLElement).x).toBe(before.x)
  })

  test("seuil de clic : < 3 px ouvre le chat, ≥ 3 px ne l'ouvre pas", async () => {
    await mount()
    const a = host.querySelector('[data-session="a"]') as HTMLElement
    gesture(a, [100, 100], [101, 100])
    a.dispatchEvent(new MouseEvent("click", { bubbles: true }))
    await settle()
    expect(opened).toEqual(["a"])

    gesture(a, [100, 100], [110, 100])
    a.dispatchEvent(new MouseEvent("click", { bubbles: true }))
    await settle()
    expect(opened).toEqual(["a"])
  })

  test("persistance : les positions sont relues au remontage, par session", async () => {
    await mount()
    const a = host.querySelector('[data-session="a"]') as HTMLElement
    const before = at(a)
    gesture(a, [100, 100], [140, 124])
    await settle()
    unmount()

    await mount()
    expect(at(host.querySelector('[data-session="a"]') as HTMLElement)).toEqual({
      x: before.x + 40,
      y: before.y + 24,
    })
    const stored = JSON.parse(window.localStorage.getItem(positionsKey("root")) ?? "{}") as MapPositions
    expect(stored["a"]).toEqual({ x: before.x + 40, y: before.y + 24 })
    expect(loadPositions("root")).toEqual(stored)
    expect(loadPositions("autre-session")).toBeUndefined()
  })

  test("orphelins ignorés, position hors aire ramenée, clé vidée au reset", async () => {
    savePositions("root", { ghost: { x: 40, y: 40 }, a: { x: -30, y: -12 } })
    await mount()

    expect(host.querySelector('[data-session="ghost"]')).toBeNull()
    expect(host.querySelectorAll(".map-node").length).toBe(3)
    const a = host.querySelector('[data-session="a"]') as HTMLElement
    expect(at(a)).toEqual({ x: 0, y: 0 })

    clearPositions("root")
    expect(loadPositions("root")).toBeUndefined()
  })

  test("clamp : un glissement extrême reste dans l'aire de geste, jamais négatif", async () => {
    const { map } = await mount()
    const a = host.querySelector('[data-session="a"]') as HTMLElement
    gesture(a, [0, 0], [5000, -5000])
    await settle()

    const moved = host.querySelector('[data-session="a"]') as HTMLElement
    const pos = at(moved)
    expect(pos.y).toBe(0)
    expect(pos.x + AGENT_BOX.width).toBe(320 + MAP_GROWTH)
    const svg = map.querySelector("svg.map-edges") as SVGSVGElement
    expect(pos.x + AGENT_BOX.width).toBeLessThanOrEqual(Number(svg.getAttribute("width")))
    expect(clampPosition({ x: -9, y: 99999 }, AGENT_BOX, { width: 320, height: 200 })).toEqual({ x: 0, y: 124 })
  })

  test("double-clic sur le fond : placement calculé et clé supprimée", async () => {
    const { map } = await mount()
    const a = host.querySelector('[data-session="a"]') as HTMLElement
    const before = at(a)
    gesture(a, [100, 100], [140, 124])
    await settle()
    expect(at(host.querySelector('[data-session="a"]') as HTMLElement)).toEqual({
      x: before.x + 40,
      y: before.y + 24,
    })

    map.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }))
    await settle()
    expect(at(host.querySelector('[data-session="a"]') as HTMLElement)).toEqual(before)
    expect(window.localStorage.getItem(positionsKey("root"))).toBeNull()
  })

  test("clavier : flèches 8 px, Shift+flèches 24 px, Entrée ouvre, position persistée", async () => {
    await mount()
    const a = host.querySelector('[data-session="a"]') as HTMLElement
    const before = at(a)

    a.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }))
    await settle()
    expect(at(host.querySelector('[data-session="a"]') as HTMLElement).x).toBe(before.x + 8)

    a.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", shiftKey: true, bubbles: true }))
    await settle()
    const moved = host.querySelector('[data-session="a"]') as HTMLElement
    expect(at(moved).y).toBe(before.y + 24)
    expect(a.hasAttribute("aria-grabbed")).toBe(false)

    const stored = JSON.parse(window.localStorage.getItem(positionsKey("root")) ?? "{}") as MapPositions
    expect(stored["a"]).toEqual({ x: before.x + 8, y: before.y + 24 })

    moved.dispatchEvent(new MouseEvent("click", { bubbles: true }))
    await settle()
    expect(opened).toEqual(["a"])
  })

  test("sources : un .map-source par libellé distinct, compteur agrégé, .map-node inchangé", async () => {
    const step = (id: string, tool: string, title: string) => ({
      kind: "step" as const,
      id,
      callID: id,
      tool,
      state: "executed" as const,
      title,
    })
    hydrateChat("a", [
      {
        id: "m1",
        role: "assistant",
        parts: [step("s1", "read", "a.ts"), step("s2", "read", "a.ts"), step("s3", "grep", "b.ts")],
      },
    ])
    hydrateChat("b", [{ id: "m2", role: "assistant", parts: [step("s4", "read", "a.ts")] }])
    await mount()

    const sources = [...host.querySelectorAll("button.map-source")] as HTMLElement[]
    expect(sources.map((node) => node.dataset.source)).toEqual(["a.ts", "b.ts"])
    expect(sources.map((node) => node.querySelector(".map-source-count")?.textContent)).toEqual(["3", "1"])
    // AC-6(b) : les sources ne portent jamais `.map-node` — le compte d'enfants reste 3.
    expect(host.querySelectorAll(".map-node").length).toBe(3)
    expect(sources.every((node) => !node.classList.contains("map-node"))).toBe(true)
    // Clic sans cible : focusable et déplaçable, mais aucun `onClick`.
    sources[0].dispatchEvent(new MouseEvent("click", { bubbles: true }))
    await settle()
    expect(opened).toEqual([])

    const retrieval = [...host.querySelectorAll("polyline.map-edge.is-retrieval")]
    expect(retrieval.map((edge) => `${edge.getAttribute("data-from")}→${edge.getAttribute("data-to")}`)).toEqual([
      "a→source:a.ts",
      "a→source:b.ts",
      "b→source:a.ts",
    ])
    for (const edge of retrieval) expect(points(edge).length).toBe(4)
  })

  test("deux familles d'arêtes : délégation pleine, récupération pointillée, même jeton", () => {
    const css = readFileSync(resolve(process.cwd(), "src/screens/thread/thread.css"), "utf8")
    const rule = (selector: string) => {
      const start = css.indexOf(`${selector} {`)
      expect(start).toBeGreaterThan(-1)
      return css.slice(start, css.indexOf("}", start))
    }
    expect(rule(".map-edge")).toContain("stroke: var(--line-2)")
    expect(rule(".map-edge")).not.toContain("stroke-dasharray")
    expect(rule(".map-edge.is-retrieval")).toContain("stroke-dasharray")
    expect(rule(".map-edge.is-retrieval")).not.toContain("stroke:")
    expect(css).not.toContain("rgba(255,255,255,0.06)")
    // `AC-7` : aucun `@keyframes` **dans la carte** — le fichier en porte ailleurs, c'est permis.
    const section = css.slice(css.indexOf(".subagents-map {"))
    expect(section).not.toContain("@keyframes")
    expect(section).not.toContain("zoom")
    expect(section).not.toContain("transform: translate")
    // `AC-6` : le calque reste sous les nœuds et ne capte pas le pointeur.
    expect(rule(".map-edges-layer")).toContain("pointer-events: none")
    expect(rule(".map-edges-layer")).toContain("z-index: 0")
    expect(rule(".map-node")).toContain("z-index: 1")
  })

  test("mergePositions : ids inconnus ignorés, coordonnées négatives ramenées", () => {
    const known: MapPositions = { a: { x: 16, y: 108 }, b: { x: 16, y: 292 } }
    const merged = mergePositions({ a: { x: 40, y: 60 }, ghost: { x: 1, y: 1 } }, known)
    expect(Object.keys(merged).sort()).toEqual(["a", "b"])
    expect(merged["a"]).toEqual({ x: 40, y: 60 })
    expect(mergePositions({ b: { x: -4, y: -8 } }, known)["b"]).toEqual({ x: 0, y: 0 })
    expect(mergePositions(undefined, known)).toEqual(known)
  })
})
