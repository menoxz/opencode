import { createSignal, onCleanup } from "solid-js"

/**
 * `GlyphSpinner` — l'indicateur d'action en cours **du TUI**, repris tel quel.
 *
 * Le TUI n'anime pas un dessin : il alterne des glyphes braille, d'une frame toutes les 80 ms
 * (`packages/opencode/src/cli/cmd/tui/component/spinner.tsx` : `SPINNER_FRAMES`, `interval={80}`).
 * C'est cette cadence et cette suite qui donnent l'identité de l'outil — un arc qui tourne ou un carré
 * à points, aussi soignés soient-ils, ne la reproduisent pas.
 *
 * Deux règles du dépôt tiennent ici :
 *  - ADR-013 §1, silence au repos : le minuteur n'existe que tant que le composant est monté, donc
 *    jamais à vide ;
 *  - `prefers-reduced-motion` : la frame reste fixe, l'information passe par `aria-label`.
 *
 * Le glyphe est en texte, pas en SVG : c'est un caractère monospace, comme dans le terminal.
 */
export const SPINNER_FRAMES = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"] as const

const INTERVAL = 80

export function GlyphSpinner(props: { class?: string; label?: string }) {
  const still =
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
      : false

  const [frame, setFrame] = createSignal(0)
  if (!still) {
    const timer = setInterval(() => setFrame((value) => (value + 1) % SPINNER_FRAMES.length), INTERVAL)
    onCleanup(() => clearInterval(timer))
  }

  return (
    <span
      class={`ui-spinner${props.class ? ` ${props.class}` : ""}`}
      role="status"
      aria-label={props.label ?? "in progress"}
    >
      <span aria-hidden="true">{SPINNER_FRAMES[frame()]}</span>
    </span>
  )
}
