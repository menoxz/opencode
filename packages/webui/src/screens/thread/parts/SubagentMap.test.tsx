import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { render } from "solid-js/web"
import { releaseChat } from "../../../shell/live"
import type { MapRoot, SubagentRow } from "../../../domain/subagents"
import { SubagentMap } from "./SubagentMap"

/**
 * Géométrie des arêtes et ancre de racine (`D-0027` `AC-6`, `D-0028`).
 *
 * Le calque est enfant de la carte. Le test mocke donc une géométrie **cohérente** (calque dans la
 * carte) **avec un offset réel** : carte `top=100`, calque `top=110` — un repère mesuré depuis la
 * carte donnerait 10 px de trop. Il vérifie aussi que les arêtes sortent par une gouttière gauche :
 * aucune ne traverse la boîte d'un nœud qui n'est pas son extrémité.
 */

vi.mock("../../../transport/session", () => ({
  listStreamMessages: vi.fn(() => Promise.resolve([])),
}))

const rect = (top: number, left: number, width: number, height: number): DOMRect =>
  ({
    top,
    left,
    width,
    height,
    bottom: top + height,
    right: left + width,
    x: left,
    y: top,
    toJSON: () => ({}),
  }) as DOMRect

const rows: SubagentRow[] = [
  { id: "a", agent: "qa", title: "A", depth: 0, parentId: "root" },
  { id: "a1", agent: "qa", title: "A1", depth: 1, parentId: "a" },
  { id: "b", agent: "qa", title: "B", depth: 0, parentId: "root" },
]
const root: MapRoot = { id: "root", agent: "general", title: "Orchestrator", status: "working" }

const settle = async () => {
  await new Promise((ready) => setTimeout(ready, 0))
}

let dispose: (() => void) | undefined
let host: HTMLDivElement

beforeEach(() => {
  releaseChat()
  host = document.createElement("div")
  host.className = "agents-body"
  document.body.appendChild(host)
})

afterEach(() => {
  dispose?.()
  host.remove()
  releaseChat()
})

const mount = async (current: MapRoot = root) => {
  dispose = render(
    () => (
      <div class="agents-panel">
        <SubagentMap rows={rows} root={current} onOpen={() => undefined} />
      </div>
    ),
    host,
  )
  await settle()
  const map = host.querySelector(".subagents-map") as HTMLElement
  const layer = host.querySelector(".map-edges-layer") as HTMLElement
  return { map, layer }
}

/** Les points d'une `<polyline>` : `[x1,y1, x2,y2, …]`. */
const points = (edge: Element): number[] =>
  (edge.getAttribute("points") ?? "")
    .trim()
    .split(/\s+/)
    .flatMap((pair) => pair.split(",").map(Number))

/** Une boîte et un chemin orthogonal : y a-t-il une intersection avec l'intérieur de la boîte ? */
function crosses(pointsValue: number[], box: { left: number; right: number; top: number; bottom: number }) {
  for (let index = 0; index + 3 < pointsValue.length; index += 2) {
    const [x1, y1] = [pointsValue[index], pointsValue[index + 1]]
    const [x2, y2] = [pointsValue[index + 2], pointsValue[index + 3]]
    const vertical = x1 === x2
    if (vertical) {
      if (x1 > box.left && x1 < box.right && Math.max(y1, y2) > box.top && Math.min(y1, y2) < box.bottom) return true
    } else if (y1 === y2) {
      if (y1 > box.top && y1 < box.bottom && Math.max(x1, x2) > box.left && Math.min(x1, x2) < box.right) return true
    }
  }
  return false
}

describe("D-0027 AC-6 / D-0028 — carte, ancre et arêtes", () => {
  test("un seul .map-root, un .map-node par sous-agent, le calque est dans la carte", async () => {
    const { map, layer } = await mount()

    expect(host.querySelectorAll(".map-root").length).toBe(1)
    expect(host.querySelectorAll(".map-node").length).toBe(3)
    expect(host.querySelectorAll("[data-session]").length).toBe(3)
    expect(layer.parentElement?.isSameNode(map)).toBe(true)
    expect(layer.closest(".subagents-map")?.isSameNode(map)).toBe(true)

    const anchor = host.querySelector(".map-root") as HTMLElement
    expect(anchor.querySelector(".map-agent")?.textContent).toBe("general")
    expect(anchor.querySelector(".map-title")?.textContent).toBe("Orchestrator")
    expect(anchor.querySelector(".map-state")?.textContent).toBe("working")
    expect(anchor.hasAttribute("data-session")).toBe(false)
  })

  test("F-28 : l'ancre affiche blocked et retombe sur « agent » sans message utilisateur", async () => {
    await mount({ id: "root", status: "blocked" })
    const anchor = host.querySelector(".map-root") as HTMLElement
    expect(anchor.querySelector(".map-agent")?.textContent).toBe("agent")
    expect(anchor.querySelector(".map-state")?.textContent).toBe("blocked")
    expect(anchor.querySelector(".map-title")?.textContent).toBe("Session")
  })

  test("une arête par couple racine→direct et parent→enfant, aucune entre non-parents", async () => {
    await mount()

    const edges = [...host.querySelectorAll("svg.map-edges polyline.map-edge")]
    expect(edges.map((edge) => [edge.getAttribute("data-from"), edge.getAttribute("data-to")])).toEqual([
      ["root", "a"],
      ["a", "a1"],
      ["root", "b"],
    ])
    expect(edges.some((edge) => edge.getAttribute("data-from") === "a" && edge.getAttribute("data-to") === "b")).toBe(
      false,
    )
    for (const edge of edges) {
      const values = points(edge)
      expect(values.length).toBe(8)
      expect(values.every((value) => Number.isFinite(value))).toBe(true)
    }
  })

  test("F-24 : coordonnées mesurées dans le repère du calque (offset 110), gouttière hors des nœuds", async () => {
    const { map, layer } = await mount()
    const anchor = host.querySelector(".map-root") as HTMLElement
    const a = host.querySelector('[data-session="a"]') as HTMLElement
    const a1 = host.querySelector('[data-session="a1"]') as HTMLElement
    const b = host.querySelector('[data-session="b"]') as HTMLElement

    // Le calque a un padding : il commence 10 px sous la carte. Mesurer depuis la carte décalerait tout.
    map.getBoundingClientRect = () => rect(100, 0, 300, 400)
    layer.getBoundingClientRect = () => rect(110, 0, 300, 380)
    anchor.getBoundingClientRect = () => rect(128, 20, 260, 40)
    a.getBoundingClientRect = () => rect(180, 40, 220, 40)
    a1.getBoundingClientRect = () => rect(280, 80, 180, 40)
    b.getBoundingClientRect = () => rect(180, 40, 220, 40)
    window.dispatchEvent(new Event("resize"))
    await settle()

    const edge = (from: string, to: string) => host.querySelector(`polyline[data-from="${from}"][data-to="${to}"]`)!
    const rootToA = points(edge("root", "a"))
    const aToA1 = points(edge("a", "a1"))

    // Racine (top 128, bas 168) → a (top 180), soustrait du calque (110) : 58 → 70.
    expect([rootToA[1], rootToA[5], rootToA[7]]).toEqual([58, 70, 70])
    // a (bas 220) → a1 (top 280) : 110 → 170.
    expect([aToA1[1], aToA1[5], aToA1[7]]).toEqual([110, 170, 170])
    // La gouttière est à gauche de tous les nœuds, les abscisses des extrémités sont centrées.
    expect(rootToA[0]).toBe(150)
    expect(rootToA[2]).toBe(8)
    expect(aToA1[6]).toBe(170)

    // Aucune arête ne traverse un nœud non extrémité (root→b passe à côté de a, même colonne).
    const boxA = { left: 40, right: 260, top: 70, bottom: 110 }
    // Boîte distincte de `a` : sans cela, le test ne prouve pas qu'une gouttière évite un **autre**
    // nœud que ses extrémités (F-30).
    const boxB = { left: 80, right: 260, top: 170, bottom: 210 }
    expect(crosses(points(edge("root", "b")), boxA)).toBe(false)
    expect(crosses(points(edge("root", "a")), boxB)).toBe(false)

    for (const line of host.querySelectorAll("polyline.map-edge")) {
      for (const value of points(line)) {
        expect(value).toBeGreaterThanOrEqual(0)
        expect(value).toBeLessThanOrEqual(380)
      }
    }
  })

  test("R2 : deux arêtes distinctes n'ont aucun segment vertical colinéaire qui se recouvre", async () => {
    const { map, layer } = await mount()
    const anchor = host.querySelector(".map-root") as HTMLElement
    const a = host.querySelector('[data-session="a"]') as HTMLElement
    const a1 = host.querySelector('[data-session="a1"]') as HTMLElement
    const b = host.querySelector('[data-session="b"]') as HTMLElement

    // `b` est **plus bas** que `a` : les deux descentes racine→enfant se recouvrent alors réellement.
    // Avec `b` à la même hauteur que `a` (géométrie du test F-24), les deux descentes seraient de
    // longueur nulle et le recouvrement disparaîtrait par accident — le test ne prouverait rien.
    map.getBoundingClientRect = () => rect(100, 0, 300, 400)
    layer.getBoundingClientRect = () => rect(110, 0, 300, 380)
    anchor.getBoundingClientRect = () => rect(128, 20, 260, 40)
    a.getBoundingClientRect = () => rect(180, 40, 220, 40)
    a1.getBoundingClientRect = () => rect(280, 80, 180, 40)
    b.getBoundingClientRect = () => rect(340, 40, 220, 40)
    window.dispatchEvent(new Event("resize"))
    await settle()

    /** Les segments verticaux d'une arête : abscisse, et intervalle `[haut, bas]` qu'elle couvre. */
    const verticals = (edge: Element) => {
      const values = points(edge)
      const lanes: { x: number; top: number; bottom: number }[] = []
      for (let index = 0; index + 3 < values.length; index += 2) {
        if (values[index] !== values[index + 2]) continue
        lanes.push({
          x: values[index],
          top: Math.min(values[index + 1], values[index + 3]),
          bottom: Math.max(values[index + 1], values[index + 3]),
        })
      }
      return lanes
    }

    const edges = [...host.querySelectorAll("polyline.map-edge")].map((edge) => ({
      name: `${edge.getAttribute("data-from")}→${edge.getAttribute("data-to")}`,
      lanes: verticals(edge),
    }))
    // Contrôle positif : chaque arête descend bien par exactement un segment vertical.
    expect(edges.map((edge) => edge.name)).toEqual(["root→a", "a→a1", "root→b"])
    for (const edge of edges) expect(edge.lanes.length).toBe(1)

    const shared: string[] = []
    for (let one = 0; one < edges.length; one++) {
      for (let two = one + 1; two < edges.length; two++) {
        for (const left of edges[one].lanes) {
          for (const right of edges[two].lanes) {
            // Colinéaire = même abscisse ; recouvrement = intersection d'intervalle de longueur > 0.
            if (left.x !== right.x) continue
            if (Math.min(left.bottom, right.bottom) > Math.max(left.top, right.top)) {
              shared.push(`${edges[one].name} / ${edges[two].name} partagent x=${left.x}`)
            }
          }
        }
      }
    }
    expect(shared).toEqual([])

    // Les voies restent dans le couloir, à gauche de la boîte la plus à gauche : aucune ne traverse
    // un nœud, ce qui est la contrainte de `D-0027` que le routage ne doit pas perdre.
    for (const edge of edges) {
      for (const lane of edge.lanes) {
        expect(lane.x).toBeLessThan(40)
        expect(lane.x).toBeGreaterThanOrEqual(0)
      }
    }
  })

  test("recalcule au scroll du panneau qui contient la carte", async () => {
    const { layer } = await mount()
    const anchor = host.querySelector(".map-root") as HTMLElement
    const a = host.querySelector('[data-session="a"]') as HTMLElement
    const a1 = host.querySelector('[data-session="a1"]') as HTMLElement
    layer.getBoundingClientRect = () => rect(110, 0, 300, 380)
    anchor.getBoundingClientRect = () => rect(128, 20, 260, 40)
    a.getBoundingClientRect = () => rect(180, 40, 220, 40)
    a1.getBoundingClientRect = () => rect(280, 80, 180, 40)
    window.dispatchEvent(new Event("resize"))
    await settle()

    const edge = () => host.querySelector('polyline[data-from="a"][data-to="a1"]')!
    expect(points(edge())[7]).toBe(170)

    a1.getBoundingClientRect = () => rect(360, 80, 180, 40)
    host.dispatchEvent(new Event("scroll"))
    await settle()

    expect(points(edge())[7]).toBe(250)
  })

  test("le contraste des arêtes vient d'un jeton, pas d'un rgba littéral", () => {
    const css = readFileSync(resolve(process.cwd(), "src/screens/thread/thread.css"), "utf8")
    const rule = css.slice(css.indexOf(".map-edge {"), css.indexOf("}", css.indexOf(".map-edge {")))
    expect(rule).toContain("stroke: var(--line-2)")
    expect(css).not.toContain("rgba(255,255,255,0.06)")
  })
})
