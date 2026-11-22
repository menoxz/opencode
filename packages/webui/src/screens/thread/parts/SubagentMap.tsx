import { For, createEffect, createSignal, on, onCleanup, onMount } from "solid-js"
import { edgePairs, type SubagentRow } from "../../../domain/subagents"
import { SubagentNode } from "./SubagentNode"

/**
 * `SubagentMap` — le DAG vertical de la carte C (`D-0027`, `AC-6`).
 *
 * Les arêtes sont une **vraie couche SVG** : une `<line>` par couple parent→enfant, dont `x1/y1/x2/y2`
 * viennent des rectangles mesurés (bas du parent → haut de l'enfant). Le span décoratif précédent ne
 * reliait rien : la QA n'a trouvé aucun `svg`, et les deux traits restaient à `y=0` au-dessus des nœuds.
 *
 * Recalcul au montage, quand les lignes changent, et au redimensionnement (`ResizeObserver`). En
 * jsdom, tous les rectangles valent zéro : le repli est **déterministe** (indice de ligne, profondeur),
 * donc les tests obtiennent des coordonnées finies et stables.
 */
type EdgeLine = { from: string; to: string; x1: number; y1: number; x2: number; y2: number }

const ROW = 56
const NODE = 48

export function SubagentMap(props: {
  rows: readonly SubagentRow[]
  current?: string
  onOpen: (id: string) => void
}) {
  let root: HTMLUListElement | undefined
  let layer: HTMLLIElement | undefined
  const [lines, setLines] = createSignal<EdgeLine[]>([])
  const [size, setSize] = createSignal({ width: 320, height: 0 })

  /**
   * La mesure se fait **dans le repère du calque**, pas dans celui de la carte : le calque est
   * `position: absolute; inset: 0` ancré sur `.subagents-map` (`position: relative`). Mesurer contre la
   * carte puis dessiner dans le calque décalait et redimensionnait les traits (QA). Si le calque n'est
   * pas encore mesurable, on retombe sur la carte, qui partage son origine.
   */
  const measure = () => {
    if (!root) return
    const frame = (layer ?? root).getBoundingClientRect?.()
    const box = root.getBoundingClientRect()
    const origin = frame && (frame.width > 0 || frame.height > 0) ? frame : box
    const nodes = new Map<string, HTMLElement>()
    for (const node of root.querySelectorAll<HTMLElement>("[data-session]")) {
      if (node.dataset.session) nodes.set(node.dataset.session, node)
    }
    const index = new Map(props.rows.map((row, position) => [row.id, position]))

    const fallback = (id: string) => {
      const position = index.get(id) ?? 0
      return { x: 80 + (props.rows[position]?.depth ?? 0) * 24, top: 52 + position * ROW }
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
      const at = fallback(id)
      return { x: at.x, top: at.top, bottom: at.top + NODE }
    }

    const next = edgePairs(props.rows).map((edge) => {
      const child = rect(edge.to)
      // La racine n'est pas un nœud : son départ est posé au-dessus du premier enfant.
      const parent = index.has(edge.from)
        ? rect(edge.from)
        : { x: child.x - 24, top: Math.max(0, child.top - ROW), bottom: Math.max(0, child.top - 12) }
      return { ...edge, x1: parent.x, y1: parent.bottom, x2: child.x, y2: child.top }
    })

    setLines(next)
    setSize({
      width: origin.width || 320,
      height: origin.height || props.rows.length * ROW + NODE + 16,
    })
  }

  onMount(() => {
    measure()
    const observer =
      typeof ResizeObserver === "function" ? new ResizeObserver(() => measure()) : undefined
    const target: Element | undefined = layer ?? root
    if (observer && target) observer.observe(target)
    // Le panneau défile (`.agents-body` en `overflow-y: auto`) : sans ce listener, les nœuds bougent
    // et les traits restent à leur ancienne place, sur le mauvais nœud.
    const scroller = root?.closest(".agents-body")
    window.addEventListener("resize", measure)
    scroller?.addEventListener("scroll", measure, { passive: true })
    onCleanup(() => {
      observer?.disconnect()
      window.removeEventListener("resize", measure)
      scroller?.removeEventListener("scroll", measure)
    })
  })

  createEffect(on(() => props.rows, () => queueMicrotask(measure)))

  return (
    <ul class="subagents-map" aria-label="Sub-agent orchestration map" ref={root}>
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
      <For each={props.rows}>
        {(row) => <SubagentNode row={row} current={props.current === row.id} onOpen={props.onOpen} />}
      </For>
    </ul>
  )
}
