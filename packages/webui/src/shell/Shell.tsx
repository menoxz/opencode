import type { JSX } from "solid-js"
import { Show } from "solid-js"

/**
 * `Shell` — la coquille de l'application (ADR-015).
 *
 * Quatre zones nommées et rien d'autre : `rail` à gauche, puis `header` / `content` / `footer` à
 * droite. Chaque écran occupe **une** zone, et la coquille lui garantit ce qu'il ne doit plus décider
 * lui-même : le fond, la largeur de lecture, le défilement, la hauteur du header, la position des
 * feuilles.
 *
 * La coquille ne connaît aucun écran. Elle reçoit le rail, et un enfant qui remplit `content` — c'est
 * la seule règle qui empêche un écran de redevenir propriétaire du cadre.
 */
export function Shell(props: {
  rail: JSX.Element
  children: JSX.Element
  /** Rempli par l'écran : où l'on est, ce qui est actif, les actions de l'écran. */
  header?: JSX.Element
  /** Rempli par l'écran, quand il a une action principale (composeur, barre d'état). */
  footer?: JSX.Element
  /** Feuilles et surfaces flottantes : au-dessus de tout, montées par la coque. */
  overlay?: JSX.Element
}) {
  return (
    <div class="app">
      <aside class="app-rail">{props.rail}</aside>

      <div class="app-main">
        <Show when={props.header}>
          <header class="app-header">{props.header}</header>
        </Show>

        <main class="app-content">{props.children}</main>

        <Show when={props.footer}>
          <footer class="app-footer">{props.footer}</footer>
        </Show>
      </div>

      <Show when={props.overlay}>
        <div class="app-overlay">{props.overlay}</div>
      </Show>
    </div>
  )
}
