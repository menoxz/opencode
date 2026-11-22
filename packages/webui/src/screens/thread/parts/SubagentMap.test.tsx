import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { render } from "solid-js/web"
import { releaseChat } from "../../../shell/live"
import type { SubagentRow } from "../../../domain/subagents"
import { SubagentMap } from "./SubagentMap"
import type { MapRoot } from "../../../domain/subagents"

/**
 * Géométrie des arêtes et ancre de racine (`D-0027` `AC-6`, `D-0028`).
 *
 * Le défaut corrigé : les traits étaient mesurés dans le repère de la carte mais dessinés dans
 * `.map-edges-layer`. Le calque est **enfant de la carte** et partage son origine ; le test mocke donc
 * une géométrie cohérente (carte et calque au même `top`) et vérifie que `y` est relatif au calque.
 * Une implémentation qui mesurerait contre la carte resterait juste ici — c'est pourquoi le test
 * vérifie aussi que le calque est bien dans la carte (F-24), et que l'ancre racine est un sommet réel.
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

const mount = async () => {
  dispose = render(
    () => (
      <div class="agents-panel">
        <SubagentMap rows={rows} root={root} onOpen={() => undefined} />
      </div>
    ),
    host,
  )
  await settle()
  const map = host.querySelector(".subagents-map") as HTMLElement
  const layer = host.querySelector(".map-edges-layer") as HTMLElement
  return { map, layer }
}

describe("D-0027 AC-6 / D-0028 — carte, ancre et arêtes", () => {
  test("un seul .map-root, un .map-node par sous-agent, le calque est dans la carte", async () => {
    const { map, layer } = await mount()

    expect(host.querySelectorAll(".map-root").length).toBe(1)
    expect(host.querySelectorAll(".map-node").length).toBe(3)
    expect(host.querySelectorAll("[data-session]").length).toBe(3)
    // F-24 : le calque est bien enfant de la carte, pas du panneau.
    expect(layer.parentElement?.isSameNode(map)).toBe(true)
    expect(layer.closest(".subagents-map")?.isSameNode(map)).toBe(true)
    // L'ancre est hors du compte des nœuds et porte la session courante.
    const anchor = host.querySelector(".map-root") as HTMLElement
    expect(anchor.querySelector(".map-agent")?.textContent).toBe("general")
    expect(anchor.querySelector(".map-title")?.textContent).toBe("Orchestrator")
    expect(anchor.hasAttribute("data-session")).toBe(false)
  })

  test("une arête par couple racine→direct et parent→enfant, aucune entre non-parents", async () => {
    await mount()

    const lines = [...host.querySelectorAll("svg.map-edges line.map-edge")]
    expect(lines.map((line) => [line.getAttribute("data-from"), line.getAttribute("data-to")])).toEqual([
      ["root", "a"],
      ["a", "a1"],
      ["root", "b"],
    ])
    // Aucune arête entre deux frères / non-parents.
    expect(
      lines.some((line) => line.getAttribute("data-from") === "a" && line.getAttribute("data-to") === "b"),
    ).toBe(false)
    for (const line of lines) {
      for (const name of ["x1", "y1", "x2", "y2"]) {
        expect(Number.isFinite(Number(line.getAttribute(name)))).toBe(true)
      }
    }
  })

  test("coordonnées mesurées dans le repère du calque, racine comprise, dans la carte", async () => {
    const { map, layer } = await mount()
    const anchor = host.querySelector(".map-root") as HTMLElement
    const a = host.querySelector('[data-session="a"]') as HTMLElement
    const a1 = host.querySelector('[data-session="a1"]') as HTMLElement
    const b = host.querySelector('[data-session="b"]') as HTMLElement

    // Géométrie **cohérente** : le calque partage l'origine de la carte (ils sont dans la même boîte).
    map.getBoundingClientRect = () => rect(100, 0, 300, 400)
    layer.getBoundingClientRect = () => rect(100, 0, 300, 400)
    anchor.getBoundingClientRect = () => rect(108, 20, 260, 40)
    a.getBoundingClientRect = () => rect(160, 40, 220, 40)
    a1.getBoundingClientRect = () => rect(260, 80, 180, 40)
    b.getBoundingClientRect = () => rect(160, 40, 220, 40)

    window.dispatchEvent(new Event("resize"))
    await settle()

    const edge = (from: string, to: string) => host.querySelector(`line[data-from="${from}"][data-to="${to}"]`)!
    const value = (line: Element, name: string) => Number(line.getAttribute(name))

    // Racine (top 108, h 40, bas 148) → a (top 160) ; repère calque top 100.
    expect(value(edge("root", "a"), "y1")).toBe(48)
    expect(value(edge("root", "a"), "y2")).toBe(60)
    // a (bas 200) → a1 (top 260).
    expect(value(edge("a", "a1"), "y1")).toBe(100)
    expect(value(edge("a", "a1"), "y2")).toBe(160)
    // x = centre réel des nœuds, dans le repère du calque.
    expect(value(edge("root", "a"), "x1")).toBe(150)
    expect(value(edge("root", "a"), "x2")).toBe(150)
    expect(value(edge("a", "a1"), "x2")).toBe(170)

    // Aucune ligne hors de la carte.
    for (const line of host.querySelectorAll("line.map-edge")) {
      for (const name of ["x1", "y1", "x2", "y2"]) {
        const coordinate = Number(line.getAttribute(name))
        expect(coordinate).toBeGreaterThanOrEqual(0)
        expect(coordinate).toBeLessThanOrEqual(400)
      }
    }
  })

  test("recalcule au scroll du panneau qui contient la carte", async () => {
    const { layer } = await mount()
    const anchor = host.querySelector(".map-root") as HTMLElement
    const a = host.querySelector('[data-session="a"]') as HTMLElement
    const a1 = host.querySelector('[data-session="a1"]') as HTMLElement
    layer.getBoundingClientRect = () => rect(100, 0, 300, 400)
    anchor.getBoundingClientRect = () => rect(108, 20, 260, 40)
    a.getBoundingClientRect = () => rect(160, 40, 220, 40)
    a1.getBoundingClientRect = () => rect(260, 80, 180, 40)
    window.dispatchEvent(new Event("resize"))
    await settle()

    const edge = () => host.querySelector('line[data-from="a"][data-to="a1"]')!
    expect(Number(edge().getAttribute("y2"))).toBe(160)

    // Le panneau défile : les nœuds descendent, le trait doit suivre.
    a1.getBoundingClientRect = () => rect(360, 80, 180, 40)
    host.dispatchEvent(new Event("scroll"))
    await settle()

    expect(Number(edge().getAttribute("y2"))).toBe(260)
  })

  test("le contraste des arêtes vient d'un jeton, pas d'un rgba littéral", () => {
    const css = readFileSync(resolve(process.cwd(), "src/screens/thread/thread.css"), "utf8")
    const rule = css.slice(css.indexOf(".map-edge {"), css.indexOf("}", css.indexOf(".map-edge {")))
    expect(rule).toContain("stroke: var(--line-2)")
    expect(css).not.toContain("rgba(255,255,255,0.06)")
  })
})
