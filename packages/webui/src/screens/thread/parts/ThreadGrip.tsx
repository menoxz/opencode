/**
 * Une poignée de bord du fil — gauche ou droite.
 *
 * Le bloc se règle **par les deux côtés** (demande du 2026-11-06) : à droite on étend la largeur, à
 * gauche on pousse le bloc vers l'intérieur en gardant le bord droit en place. Une seule poignée à
 * droite obligeait à élargir puis à renoncer à lire à côté du rail.
 *
 * La bande fait 12 px, invisible au repos : elle ne se signale qu'au survol, au focus et pendant le
 * glissement — le silence au repos reste tenu (ADR-013 §1), et rien n'est caché pour autant.
 */
export function ThreadGrip(props: {
  side: "left" | "right"
  dragging?: "left" | "right"
  onDrag: (event: PointerEvent & { currentTarget: HTMLElement }, side: "left" | "right") => void
  onReset: () => void
  onNudge: (side: "left" | "right", direction: 1 | -1, column?: HTMLElement) => void
}) {
  const label = () => (props.side === "left" ? "Left edge of the thread" : "Right edge of the thread")

  return (
    <div
      class="thread-resize"
      classList={{ "thread-resize-left": props.side === "left" }}
      role="separator"
      aria-orientation="vertical"
      aria-label={label()}
      tabIndex={0}
      data-dragging={props.dragging === props.side ? "true" : "false"}
      onPointerDown={(event) => props.onDrag(event, props.side)}
      // Double-clic : retour au défaut de la feuille de style, des deux côtés.
      onDblClick={props.onReset}
      onKeyDown={(event) => {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return
        event.preventDefault()
        const column = (event.currentTarget as HTMLElement).parentElement ?? undefined
        // La flèche qui s'éloigne du bloc l'élargit : vers la gauche pour le bord gauche, vers la
        // droite pour le bord droit. Une seule convention, donc rien à apprendre.
        const direction = event.key === "ArrowRight" ? 1 : -1
        props.onNudge(props.side, (props.side === "left" ? -direction : direction) as 1 | -1, column)
      }}
    />
  )
}
