import { GlyphSpinner } from "./glyph-spinner"

/**
 * `Spinner` — l'indicateur d'« action en cours ».
 *
 * Il délègue au **glyphe du TUI** (`ui/glyph-spinner.tsx`) : frames braille à 80 ms, comme le terminal.
 * Un dessin SVG qui tourne aurait été une seconde identité pour le même état, et la demande du
 * 2026-11-08 est explicite — c'est l'animation du TUI qui doit être reprise.
 *
 * Les règles qui tiennent ici :
 *  - ADR-013 §1, silence au repos : le minuteur n'existe que tant que le composant est monté ;
 *  - accessibilité : le dessin est `aria-hidden`, un `aria-label` dit que ça travaille ;
 *  - `prefers-reduced-motion` : frame fixe, l'information reste portée par le texte accessible.
 */
export function Spinner(props: { label?: string }) {
  return <GlyphSpinner label={props.label} />
}
