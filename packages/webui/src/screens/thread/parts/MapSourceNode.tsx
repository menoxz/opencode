import type { SourceNode } from "../../../domain/subagents"
import type { MapPosition } from "../map-layout"

/**
 * `MapSourceNode` — un **sommet source** du canevas RAG (`D-0034`).
 *
 * Ce n'est pas un nœud de sous-agent : la classe est `.map-source`, donc `AC-6(b)`
 * (« un nœud par sous-agent ») reste vrai et le compte de `.map-node` ne bouge pas.
 *
 * **Aucune navigation au clic.** Une source n'a pas d'écran cible : cliquer dessus ne peut rien
 * ouvrir de vrai. Le bouton reste donc focusable et déplaçable (souris, flèches) sans `onClick` —
 * l'alternative serait un lien mort ou une fiche inventée.
 */
export function MapSourceNode(props: {
  source: SourceNode
  position: MapPosition
  onMove: (next: MapPosition) => void
  onCommit: () => void
}) {
  const step = (event: KeyboardEvent) => (event.shiftKey ? 24 : 8)

  return (
    <button
      type="button"
      class="map-source"
      data-source={props.source.label}
      title={props.source.label}
      style={{ left: `${props.position.x}px`, top: `${props.position.y}px` }}
      onPointerDown={(event) => {
        const handle = event.currentTarget
        if (event.button !== 0) return
        event.preventDefault()
        const startX = event.clientX
        const startY = event.clientY
        const base = { ...props.position }
        try {
          handle.setPointerCapture(event.pointerId)
        } catch {
          // jsdom n'implémente pas la capture ; le geste reste fonctionnel par les écouteurs locaux.
        }
        const move = (moveEvent: PointerEvent) => {
          props.onMove({
            x: base.x + Math.round(moveEvent.clientX - startX),
            y: base.y + Math.round(moveEvent.clientY - startY),
          })
        }
        const stop = () => {
          handle.removeEventListener("pointermove", move)
          handle.removeEventListener("pointerup", stop)
          handle.removeEventListener("pointercancel", stop)
          props.onCommit()
        }
        handle.addEventListener("pointermove", move)
        handle.addEventListener("pointerup", stop)
        handle.addEventListener("pointercancel", stop)
      }}
      onKeyDown={(event) => {
        const delta =
          event.key === "ArrowLeft"
            ? { x: -step(event), y: 0 }
            : event.key === "ArrowRight"
              ? { x: step(event), y: 0 }
              : event.key === "ArrowUp"
                ? { x: 0, y: -step(event) }
                : event.key === "ArrowDown"
                  ? { x: 0, y: step(event) }
                  : undefined
        if (!delta) return
        event.preventDefault()
        props.onMove({ x: props.position.x + delta.x, y: props.position.y + delta.y })
        props.onCommit()
      }}
    >
      <span class="map-source-label">{props.source.label}</span>
      <span class="map-source-count">{props.source.count}</span>
    </button>
  )
}
