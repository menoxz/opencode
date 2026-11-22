import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { render } from "solid-js/web"
import { releaseChat } from "../../../shell/live"
import { SubagentMap } from "./SubagentMap"
import type { SubagentRow } from "../../../domain/subagents"

/**
 * Géométrie des arêtes (`D-0027`, `AC-6`, `F-13`).
 *
 * Le défaut corrigé : les traits étaient mesurés dans le repère de `.subagents-map` mais dessinés dans
 * `.map-edges-layer`, un calque `absolute` ancré au **panneau** (`fixed`) tant que la carte n'était pas
 * `position: relative`. Le test pose donc des rectangles **différents** pour la carte (top 100) et le
 * calque (top 0) : une implémentation qui mesure contre la carte rend `y1=60/y2=120`, la bonne rend
 * `y1=160/y2=220`. Il échoue avec l'ancien repère.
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

describe("D-0027 AC-6 — arêtes ancrées au calque de la carte", () => {
  test("mesure dans le repère du calque, centres des nœuds, une ligne par couple, dans la carte", async () => {
    dispose = render(
      () => (
        <div class="agents-panel">
          <SubagentMap rows={rows} onOpen={() => undefined} />
        </div>
      ),
      host,
    )
    await settle()

    const map = host.querySelector(".subagents-map") as HTMLElement
    const layer = host.querySelector(".map-edges-layer") as HTMLElement
    const a = host.querySelector('[data-session="a"]') as HTMLElement
    const a1 = host.querySelector('[data-session="a1"]') as HTMLElement
    const b = host.querySelector('[data-session="b"]') as HTMLElement

    // La carte est plus bas que le calque : c'est exactement le cas qui décalait les traits.
    map.getBoundingClientRect = () => rect(100, 0, 300, 400)
    layer.getBoundingClientRect = () => rect(0, 0, 300, 400)
    a.getBoundingClientRect = () => rect(120, 20, 200, 40)
    a1.getBoundingClientRect = () => rect(220, 60, 200, 40)
    b.getBoundingClientRect = () => rect(120, 20, 200, 40)

    window.dispatchEvent(new Event("resize"))
    await settle()

    const lines = [...host.querySelectorAll("svg.map-edges line.map-edge")]
    expect(lines.length).toBe(3)
    expect(lines.map((line) => [line.getAttribute("data-from"), line.getAttribute("data-to")])).toEqual([
      ["root", "a"],
      ["a", "a1"],
      ["root", "b"],
    ])

    const edge = host.querySelector('line[data-from="a"][data-to="a1"]')!
    const value = (name: string) => Number(edge.getAttribute(name))
    // y = rectangle du nœud − origine du **calque** (0), jamais − origine de la carte (100).
    expect(value("y1")).toBe(160)
    expect(value("y2")).toBe(220)
    // x = centre réel des nœuds, dans le repère du calque.
    expect(value("x1")).toBe(120)
    expect(value("x2")).toBe(160)

    // Aucune ligne hors de la carte.
    for (const line of lines) {
      for (const name of ["x1", "y1", "x2", "y2"]) {
        const coordinate = Number(line.getAttribute(name))
        expect(Number.isFinite(coordinate)).toBe(true)
        expect(coordinate).toBeGreaterThanOrEqual(0)
        expect(coordinate).toBeLessThanOrEqual(400)
      }
    }
  })

  test("recalcule au scroll du panneau qui contient la carte", async () => {
    dispose = render(
      () => (
        <div class="agents-panel">
          <SubagentMap rows={rows} onOpen={() => undefined} />
        </div>
      ),
      host,
    )
    await settle()

    const layer = host.querySelector(".map-edges-layer") as HTMLElement
    const a = host.querySelector('[data-session="a"]') as HTMLElement
    const a1 = host.querySelector('[data-session="a1"]') as HTMLElement
    layer.getBoundingClientRect = () => rect(0, 0, 300, 400)
    a.getBoundingClientRect = () => rect(120, 20, 200, 40)
    a1.getBoundingClientRect = () => rect(220, 60, 200, 40)
    window.dispatchEvent(new Event("resize"))
    await settle()

    const edge = () => host.querySelector('line[data-from="a"][data-to="a1"]')!
    expect(Number(edge().getAttribute("y2"))).toBe(220)

    // Le panneau défile : les nœuds descendent, le trait doit suivre.
    a1.getBoundingClientRect = () => rect(320, 60, 200, 40)
    host.dispatchEvent(new Event("scroll"))
    await settle()

    expect(Number(edge().getAttribute("y2"))).toBe(320)
  })
})
