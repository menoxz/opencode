import { For, createEffect, createSignal, on, onCleanup, onMount } from "solid-js"
import { edgePairs, type MapRoot, type SubagentRow } from "../../../domain/subagents"
import { SubagentNode } from "./SubagentNode"

/**
 * `SubagentMap` — le DAG vertical de la carte C (`D-0027`, `AC-6`, `D-0028`).
 *
 * Deux sommets distincts : `.map-root`, unique (session courante), et `.map-node`, un par sous-agent.
 * Les arêtes sont une couche SVG mesurée dans le repère du calque, une `<polyline>` par couple
 * racine→direct ou parent→enfant. Chaque trait sort par une **gouttière gauche** avant de descendre,
 * donc aucune arête ne traverse la boîte d'un nœud qui n'est pas son extrémité.
 */
type EdgeLine = { from: string; to: string; points: string }

const ROW = 56
const NODE = 48
const GUTTER = 12

export function SubagentMap(props: {
  rows: readonly SubagentRow[]
  root: MapRoot
  current?: string
  onOpen: (id: string) => void
}) {
  let map: HTMLUListElement | undefined
  let layer: HTMLLIElement | undefined
  const [lines, setLines] = createSignal<EdgeLine[]>([])
  const [size, setSize] = createSignal({ width: 320, height: 0 })

  const measure = () => {
    if (!map) return
    const frame = (layer ?? map).getBoundingClientRect?.()
    const box = map.getBoundingClientRect()
    const origin = frame && (frame.width > 0 || frame.height > 0) ? frame : box
    const nodes = new Map<string, HTMLElement>()
    for (const node of map.querySelectorAll<HTMLElement>("[data-session]")) {
      if (node.dataset.session) nodes.set(node.dataset.session, node)
    }
    const anchor = map.querySelector<HTMLElement>(".map-root")
    if (anchor) nodes.set(props.root.id, anchor)
    const index = new Map(props.rows.map((row, position) => [row.id, position]))

    type Box = { x: number; left: number; top: number; bottom: number }
    const fallback = (id: string): Box => {
      if (id === props.root.id) return { x: 80, left: 20, top: 8, bottom: 8 + NODE }
      const position = index.get(id) ?? 0
      const top = 12 + ROW + position * ROW
      return { x: 80 + (props.rows[position]?.depth ?? 0) * 24, left: 40, top, bottom: top + NODE }
    }

    const rect = (id: string): Box => {
      const node = nodes.get(id)
      const measured = node?.getBoundingClientRect()
      if (measured && measured.height > 0) {
        return {
          x: measured.left - origin.left + measured.width / 2,
          left: measured.left - origin.left,
          top: measured.top - origin.top,
          bottom: measured.top - origin.top + measured.height,
        }
      }
      return fallback(id)
    }

    const boxes = [...nodes.keys()].map(rect)
    // Gouttière à gauche de tous les sommets : les segments verticaux ne traversent aucune boîte.
    const gutter = boxes.length > 0 ? Math.max(2, Math.min(...boxes.map((entry) => entry.left)) - GUTTER) : 2

    /**
     * **Une voie verticale par arête** (`R2`, résidu `EDGES-SHARED-EXIT-RUN`) : toutes les arêtes
     * descendaient le long de la même abscisse, donc deux descentes de même intervalle se
     * superposaient exactement. Les voies se répartissent dans le couloir qui sépare la gouttière de
     * la boîte la plus à gauche — elles restent donc hors de toute boîte, y compris celle d'un nœud
     * qui n'est pas l'extrémité de l'arête.
     */
    const edges = edgePairs(props.rows).filter((edge) => nodes.has(edge.from) && nodes.has(edge.to))
    const corridor = boxes.length > 0 ? Math.min(...boxes.map((entry) => entry.left)) - 2 : gutter
    const laneStep = edges.length > 1 ? Math.max(0, corridor - gutter) / (edges.length - 1) : 0
    const next = edges.map((edge, lane) => {
      const parent = rect(edge.from)
      const child = rect(edge.to)
      const laneX = gutter + lane * laneStep
      return {
        ...edge,
        points: [
          `${parent.x},${parent.bottom}`,
          `${laneX},${parent.bottom}`,
          `${laneX},${child.top}`,
          `${child.x},${child.top}`,
        ].join(" "),
      }
    })

    setLines(next)
    setSize({
      width: origin.width || 320,
      height: origin.height || props.rows.length * ROW + NODE * 2 + 24,
    })
  }

  onMount(() => {
    measure()
    const observer =
      typeof ResizeObserver === "function" ? new ResizeObserver(() => measure()) : undefined
    const target: Element | undefined = layer ?? map
    if (observer && target) observer.observe(target)
    const scroller = map?.closest(".agents-body")
    window.addEventListener("resize", measure)
    scroller?.addEventListener("scroll", measure, { passive: true })
    onCleanup(() => {
      observer?.disconnect()
      window.removeEventListener("resize", measure)
      scroller?.removeEventListener("scroll", measure)
    })
  })

  createEffect(on(() => [props.rows, props.root] as const, () => queueMicrotask(measure)))

  return (
    <ul class="subagents-map" aria-label="Sub-agent orchestration map" ref={map}>
      <li class="map-edges-layer" aria-hidden="true" ref={layer}>
        <svg
          class="map-edges"
          width={size().width}
          height={size().height}
          viewBox={`0 0 ${size().width} ${size().height}`}
        >
          <For each={lines()}>
            {(line) => (
              <polyline
                class="map-edge"
                data-from={line.from}
                data-to={line.to}
                points={line.points}
              />
            )}
          </For>
        </svg>
      </li>

      <li class="map-root" data-root={props.root.id}>
        <span class="map-head">
          <span class="map-agent">{props.root.agent ?? "agent"}</span>
          {props.root.status ? <span class="map-state">{props.root.status}</span> : null}
        </span>
        <span class="map-title">{props.root.title ?? "Session"}</span>
      </li>

      <For each={props.rows}>
        {(row) => <SubagentNode row={row} current={props.current === row.id} onOpen={props.onOpen} />}
      </For>
    </ul>
  )
}
