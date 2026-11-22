import { For, createEffect, createSignal, on, onCleanup, onMount } from "solid-js"
import { edgePairs, type MapRoot, type SubagentRow } from "../../../domain/subagents"
import { SubagentNode } from "./SubagentNode"

/**
 * `SubagentMap` — le DAG vertical de la carte C (`D-0027`, `AC-6`, `D-0028`).
 *
 * Deux sortes de sommets, et une distinction qui n'est pas cosmétique :
 *  - `.map-root`, **unique**, représente la session courante (titre, agent, statut) ;
 *  - `.map-node`, **un par sous-agent**, garde le compte d'`AC-6(b)` inchangé.
 *
 * Les arêtes sont une vraie couche SVG : une `<line>` par couple racine→enfant direct et
 * parent→enfant, mesurée dans le repère du calque, jamais vers un non-nœud. Le contraste vient de
 * `--line-2` — visible sans devenir un accent.
 */
type EdgeLine = { from: string; to: string; x1: number; y1: number; x2: number; y2: number }

const ROW = 56
const NODE = 48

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

  /**
   * La mesure se fait **dans le repère du calque**, pas dans celui de la carte : le calque est
   * `position: absolute; inset: 0` ancré sur `.subagents-map`. Mesurer contre la carte puis dessiner
   * dans le calque décalait et redimensionnait les traits. L'ancre de racine est mesurée comme les
   * nœuds, avec le même repli déterministe quand jsdom ne calcule aucun rectangle.
   */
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

    const fallback = (id: string) => {
      if (id === props.root.id) return { x: 80, top: 8, bottom: 8 + NODE }
      const position = index.get(id) ?? 0
      const top = 12 + ROW + position * ROW
      return { x: 80 + (props.rows[position]?.depth ?? 0) * 24, top, bottom: top + NODE }
    }

    const rect = (id: string) => {
      const node = nodes.get(id)
      const measured = node?.getBoundingClientRect()
      if (measured && measured.height > 0) {
        return {
          x: measured.left - origin.left + measured.width / 2,
          top: measured.top - origin.top,
          bottom: measured.top - origin.top + measured.height,
        }
      }
      return fallback(id)
    }

    const next = edgePairs(props.rows)
      // Aucune arête vers un non-nœud : `from` doit être la racine ou une ligne, `to` une ligne.
      .filter((edge) => nodes.has(edge.from) && nodes.has(edge.to))
      .map((edge) => {
        const parent = rect(edge.from)
        const child = rect(edge.to)
        return { ...edge, x1: parent.x, y1: parent.bottom, x2: child.x, y2: child.top }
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
    // Le panneau défile (`.agents-body` en `overflow-y: auto`) : sans ce listener, les nœuds bougent
    // et les traits restent à leur ancienne place.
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
              <line
                class="map-edge"
                data-from={line.from}
                data-to={line.to}
                x1={line.x1}
                y1={line.y1}
                x2={line.x2}
                y2={line.y2}
              />
            )}
          </For>
        </svg>
      </li>

      {/* L'ancre de racine : unique, hors `.map-node`, donc hors du compte `AC-6(b)`. */}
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
