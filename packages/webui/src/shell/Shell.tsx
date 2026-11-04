import { Show } from "solid-js"
import type { JSX } from "solid-js"
import { Tooltip } from "../ui/Tooltip"

/**
 * `Shell` — la coquille de l'application (ADR-015).
 *
 * Quatre zones nommées et rien d'autre : `rail` à gauche, puis `header` / `content` / `footer` à
 * droite. Chaque écran occupe **une** zone, et la coquille lui garantit ce qu'il ne doit plus décider
 * lui-même : le fond, la largeur de lecture, le défilement, la hauteur du header, la position des
 * feuilles.
 *
 * Deux ajouts du 2026-11-03, chacun pour une raison mesurable :
 *  - **le rail se replie** : sur un écran étroit, 280 px de navigation permanents laissent 480 px au
 *    contenu. Le repli est un état de la coquille, pas du rail — c'est elle qui possède la grille ;
 *  - **une poignée reste visible quand le rail est replié**. Sans elle, le rail disparaît sans retour
 *    possible autre que le raccourci, et un raccourci qu'on ne connaît pas n'est pas une affordance.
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
  /** Rail replié : la colonne passe à zéro, le contenu prend la place. */
  railHidden?: boolean
  onShowRail?: () => void
}) {
  return (
    <div class="app" classList={{ "is-rail-hidden": props.railHidden }}>
      <aside class="app-rail">{props.rail}</aside>

      <Show when={props.railHidden}>
        <Tooltip label="Show sidebar (⌘B)" side="bottom">
          <button class="app-rail-reveal" aria-label="Show sidebar" onClick={() => props.onShowRail?.()}>
            <span aria-hidden="true">›</span>
          </button>
        </Tooltip>
      </Show>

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
