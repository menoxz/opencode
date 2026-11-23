import { For, createEffect, createMemo, createSignal, on, onCleanup, onMount } from "solid-js"
import {
  edgePairs,
  retrievalEdges,
  sourceNodes,
  sourceNodeId,
  type AgentMessages,
  type MapRoot,
  type SubagentRow,
} from "../../../domain/subagents"
import { chatState, subscribeChat } from "../../../shell/live"
import {
  MAP_GROWTH,
  boxOf,
  canvasSize,
  clampPosition,
  initialLayout,
  type MapBox,
  type MapPosition,
  type MapPositions,
} from "../map-layout"
import { clearPositions, loadPositions, mergePositions, savePositions } from "../map-positions"
import { orderedMessages } from "../runtime"
import { ensureSubagentHistory } from "../subagent-history"
import { MapSourceNode } from "./MapSourceNode"
import { SubagentNode } from "./SubagentNode"

/**
 * `SubagentMap` — le canevas RAG de la carte (`D-0034`).
 *
 * Les sommets sont des **agents** (`button.map-node`, un par sous-agent) et des **sources**
 * (`button.map-source`, un par libellé distinct, hors du compte de `.map-node`). Les arêtes sont
 * recalculées à chaque déplacement depuis les centres réels : deux familles, délégation
 * `parent→enfant` et récupération `agent→source`, différenciées par `stroke-dasharray`.
 *
 * Il n'y a **plus de gouttière, de couloir ni de pas de voie** : ces trois calculs mesuraient les
 * nœuds pour router les arêtes autour d'eux, et c'est ce qui produisait le couloir de 4 px
 * (`F-QA-02`). Un nœud est à une position ; l'arête relie deux centres. Conséquence assumée : deux
 * arêtes peuvent croiser un nœud qui n'est pas leur extrémité, ce que `D-0034` acte explicitement.
 *
 * Le canevas défile sur deux axes et ne zoome pas. Les positions sont propres à la session et
 * relues au montage ; un double-clic sur le fond revient au placement calculé et efface la clé.
 *
 * **Sa hauteur est déclarée**, pas déduite de ses enfants : tous les sommets sont en
 * `position: absolute`, donc hors flux, et un canevas sans hauteur mesurait `clientHeight = 0` — avec
 * `overflow: auto`, toute la carte était découpée et `elementFromPoint` rendait le parent pour 0/20
 * nœuds (QA 2026-11-23). La valeur vient du même `canvasSize()` que les arêtes, donc elle est juste
 * au premier rendu, sans mesure post-mount ni `ResizeObserver`.
 */
type EdgeLine = { from: string; to: string; points: string; retrieval: boolean }

export function SubagentMap(props: {
  rows: readonly SubagentRow[]
  root: MapRoot
  current?: string
  onOpen: (id: string) => void
}) {
  const [stored, setStored] = createSignal<MapPositions>(loadPositions(props.root.id) ?? {})
  const [tick, setTick] = createSignal(0)

  const messages = createMemo<AgentMessages>(() => {
    tick()
    return new Map(props.rows.map((row) => [row.id, orderedMessages(chatState(row.id))]))
  })
  const sources = createMemo(() => sourceNodes(props.rows, messages()))
  const base = createMemo(() => initialLayout([{ id: props.root.id, depth: 0 }, ...props.rows], sources()))

  /** Le placement effectif : le calculé, recouvert des positions rangées — ids inconnus ignorés. */
  const positions = createMemo<MapPositions>(() => mergePositions(stored(), base()))

  const boxes = createMemo(() => {
    const out: Record<string, MapBox> = {}
    for (const id of Object.keys(positions())) out[id] = boxOf(id)
    return out
  })
  const size = createMemo(() => canvasSize(positions(), boxes()))

  /**
   * L'aire de geste : l'étendue rendue plus une réserve. Sans réserve, le nœud le plus éloigné ne
   * pourrait jamais reculer le bord, et le canevas resterait figé à sa première étendue.
   */
  const reach = () => ({ width: size().width + MAP_GROWTH, height: size().height + MAP_GROWTH })

  const move = (id: string, next: MapPosition) => {
    setStored({ ...stored(), [id]: clampPosition(next, boxOf(id), reach()) })
  }
  const commit = () => savePositions(props.root.id, mergePositions(stored(), base()))
  const reset = () => {
    setStored({})
    clearPositions(props.root.id)
  }

  const line = (from: string, to: string, retrieval: boolean): EdgeLine => {
    const start = positions()[from]
    const end = positions()[to]
    const a = boxOf(from)
    const b = boxOf(to)
    return {
      from,
      to,
      retrieval,
      points: `${start.x + a.width / 2},${start.y + a.height / 2} ${end.x + b.width / 2},${end.y + b.height / 2}`,
    }
  }

  const edges = createMemo<EdgeLine[]>(() => {
    const known = (id: string) => Boolean(positions()[id])
    return [
      ...edgePairs(props.rows)
        .filter((edge) => known(edge.from) && known(edge.to))
        .map((edge) => line(edge.from, edge.to, false)),
      ...retrievalEdges(props.rows, messages())
        .filter((edge) => known(edge.from) && known(edge.to))
        .map((edge) => line(edge.from, edge.to, true)),
    ]
  })

  // Un seul abonnement par sous-agent : une trame met à jour ses sources sans reconstruire la carte.
  onMount(() => {
    const stops = new Map<string, () => void>()
    const sync = () => {
      for (const row of props.rows) {
        if (stops.has(row.id)) continue
        ensureSubagentHistory(row.id)
        stops.set(row.id, subscribeChat(row.id, () => setTick((value) => value + 1)))
      }
    }
    sync()
    createEffect(on(() => props.rows.map((row) => row.id).join("\u0000"), () => sync()))
    onCleanup(() => {
      for (const stop of stops.values()) stop()
      stops.clear()
    })
  })

  return (
    <div
      class="subagents-map"
      aria-label="Sub-agent orchestration map"
      style={{ height: `${size().height}px` }}
      onDblClick={(event) => {
        if ((event.target as Element).closest?.(".map-node, .map-source, .map-root")) return
        reset()
      }}
    >
      <div
        class="map-edges-layer"
        aria-hidden="true"
        style={{ width: `${size().width}px`, height: `${size().height}px` }}
      >
        <svg
          class="map-edges"
          width={size().width}
          height={size().height}
          viewBox={`0 0 ${size().width} ${size().height}`}
        >
          <For each={edges()}>
            {(edge) => (
              <polyline
                class="map-edge"
                classList={{ "is-retrieval": edge.retrieval }}
                data-from={edge.from}
                data-to={edge.to}
                points={edge.points}
              />
            )}
          </For>
        </svg>
      </div>

      <div
        class="map-root"
        data-root={props.root.id}
        style={{ left: `${positions()[props.root.id]?.x ?? 0}px`, top: `${positions()[props.root.id]?.y ?? 0}px` }}
      >
        <span class="map-head">
          <span class="map-agent">{props.root.agent ?? "agent"}</span>
          {props.root.status ? <span class="map-state">{props.root.status}</span> : null}
        </span>
        <span class="map-title">{props.root.title ?? "Session"}</span>
      </div>

      <For each={props.rows}>
        {(row) => (
          <SubagentNode
            row={row}
            current={props.current === row.id}
            position={positions()[row.id] ?? { x: 0, y: 0 }}
            onMove={(next) => move(row.id, next)}
            onCommit={commit}
            onOpen={props.onOpen}
          />
        )}
      </For>

      <For each={sources()}>
        {(source) => (
          <MapSourceNode
            source={source}
            position={positions()[sourceNodeId(source.label)] ?? { x: 0, y: 0 }}
            onMove={(next) => move(source.id, next)}
            onCommit={commit}
          />
        )}
      </For>
    </div>
  )
}
