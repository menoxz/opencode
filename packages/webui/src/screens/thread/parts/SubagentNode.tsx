import { createSignal, onMount } from "solid-js"
import {
  contextTokens,
  contextVolume,
  dominantSources,
  type SubagentRow,
} from "../../../domain/subagents"
import { orderedMessages } from "../runtime"
import { ensureSubagentHistory } from "../subagent-history"
import { useSubagentState } from "../subagent-state"
import type { MapPosition } from "../map-layout"

/**
 * `SubagentNode` — un nœud de la carte C : agent, statut, tâche, **contexte** et deux sources.
 *
 * **Aucune donnée inventée.** Le volume est le contexte du dernier tour (`input + cache`) ; si le
 * serveur ne le donne pas, il est omis — jamais remplacé par la production (`output + reasoning`) sous
 * le mot « context ». Les sources sont les lectures réelles ; une session non chargée n'affiche rien
 * tant que son historique n'est pas arrivé.
 *
 * **Un seul store.** L'historique est hydraté dans `shell/live.ts` (`ensureSubagentHistory`), le même
 * que celui du `Thread` ; ce nœud ne fait que lire l'état partagé. Il n'y a pas de cache parallèle ni
 * de second lecteur.
 *
 * **Déplaçable, mais toujours un bouton** (`D-0034`). Un déplacement de moins de 3 px reste un clic :
 * sans ce seuil, un tremblement de souris rendrait le chat inouvrable. Les flèches déplacent (8 px,
 * 24 px avec `Shift`) sans jamais voler `Entrée` ni `Espace`, qui activent le bouton.
 */
const CLICK_THRESHOLD = 3
const KEY_STEP = 8
const KEY_STEP_LARGE = 24

export function SubagentNode(props: {
  row: SubagentRow
  current: boolean
  position: MapPosition
  onMove: (next: MapPosition) => void
  onCommit: () => void
  onOpen: (id: string) => void
}) {
  const agent = useSubagentState(props.row.id)
  const [dragged, setDragged] = createSignal(false)
  let travelled = 0
  onMount(() => ensureSubagentHistory(props.row.id))

  const messages = () => orderedMessages(agent.state())
  const volume = () => contextVolume(contextTokens(messages()))
  const sources = () => dominantSources(messages())

  return (
    <button
      type="button"
      class="map-node"
      classList={{ "is-current": props.current, "is-blocked": agent.blocked(), "is-busy": agent.status() === "busy" }}
      data-session={props.row.id}
      data-depth={props.row.depth}
      data-parent={props.row.parentId}
      data-status={agent.status()}
      style={{
        left: `${props.position.x}px`,
        top: `${props.position.y}px`,
        "--sub-depth": `${props.row.depth}`,
      }}
      aria-current={props.current ? "true" : undefined}
      onClick={() => {
        if (dragged()) {
          setDragged(false)
          return
        }
        props.onOpen(props.row.id)
      }}
      onPointerDown={(event) => {
        if (event.button !== 0) return
        const handle = event.currentTarget
        event.preventDefault()
        const startX = event.clientX
        const startY = event.clientY
        const base = { ...props.position }
        travelled = 0
        setDragged(false)
        try {
          handle.setPointerCapture(event.pointerId)
        } catch {
          // jsdom n'implémente pas la capture ; les écouteurs locaux suffisent au geste.
        }
        const move = (moveEvent: PointerEvent) => {
          const dx = Math.round(moveEvent.clientX - startX)
          const dy = Math.round(moveEvent.clientY - startY)
          travelled = Math.max(travelled, Math.abs(dx), Math.abs(dy))
          props.onMove({ x: base.x + dx, y: base.y + dy })
        }
        const stop = () => {
          handle.removeEventListener("pointermove", move)
          handle.removeEventListener("pointerup", stop)
          handle.removeEventListener("pointercancel", stop)
          // Sous le seuil, c'est un clic : `onClick` ouvre le chat et rien n'est persisté.
          if (travelled < CLICK_THRESHOLD) return
          setDragged(true)
          props.onCommit()
        }
        handle.addEventListener("pointermove", move)
        handle.addEventListener("pointerup", stop)
        handle.addEventListener("pointercancel", stop)
      }}
      onKeyDown={(event) => {
        const step = event.shiftKey ? KEY_STEP_LARGE : KEY_STEP
        const delta =
          event.key === "ArrowLeft"
            ? { x: -step, y: 0 }
            : event.key === "ArrowRight"
              ? { x: step, y: 0 }
              : event.key === "ArrowUp"
                ? { x: 0, y: -step }
                : event.key === "ArrowDown"
                  ? { x: 0, y: step }
                  : undefined
        if (!delta) return
        event.preventDefault()
        props.onMove({ x: props.position.x + delta.x, y: props.position.y + delta.y })
        props.onCommit()
      }}
    >
      <span class="map-head">
        <span class="map-agent">{props.row.agent}</span>
        {agent.label() ? <span class="map-state">{agent.label()}</span> : null}
      </span>
      <span class="map-title">{props.row.title || "untitled task"}</span>
      {volume() ? <span class="map-context">{volume()} context</span> : null}
      {sources().length > 0 ? (
        <span class="map-sources">
          {sources().map((source) => (
            <span class="map-source" data-source={source.name}>
              {source.name}
            </span>
          ))}
        </span>
      ) : null}
    </button>
  )
}
