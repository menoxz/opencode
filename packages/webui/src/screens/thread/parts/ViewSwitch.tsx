import { For } from "solid-js"
import { THREAD_VIEWS, nextView, viewCopy, type ThreadView } from "../views"

/**
 * `ViewSwitch` — la porte de vue du fil : **Conversation** / **Logs** (ADR-017 §H L2).
 *
 * Deux `<button>` natifs, et c'est une décision : `aria-pressed` dit l'état, Entrée et Espace
 * fonctionnent sans code, le focus est visible par le navigateur et `Tab` ne piège personne. Un
 * `role="tablist"` aurait imposé les flèches et un ordre de tabulation à réécrire ; un contrôle de
 * choix (`ui/Select`) aurait caché le choix derrière un clic de plus.
 *
 * Les libellés sont **visibles** : un pictogramme seul obligerait à deviner.
 *
 * **Deux apparences, un seul contrôle** (D-0012). Dans la barre de navigation (`nav`), l'item prend la
 * classe `.thread-nav-item` : même hauteur et même survol que `Home` et `Goal`, sinon la barre se lit
 * comme trois objets différents. Hors de la barre, la primitive `.ui-button` reste utilisée — aucune
 * seconde apparence de bouton n'est inventée.
 */
export function ViewSwitch(props: {
  view: ThreadView
  onView: (view: ThreadView) => void
  /** Dans la barre de navigation unifiée : les items suivent le style de la barre (D-0012). */
  nav?: boolean
}) {
  const copy = viewCopy()
  const inNav = () => props.nav === true

  const label = (view: ThreadView) => (view === "logs" ? copy.logs : copy.conversation)

  return (
    <div
      class="thread-views"
      role="group"
      aria-label={copy.group}
      style={{ display: "flex", gap: "var(--space-2)" }}
    >
      <For each={THREAD_VIEWS}>
        {(view) => (
          <button
            type="button"
            class={inNav() ? "thread-nav-item" : "ui-button"}
            classList={
              inNav()
                ? { "is-current": props.view === view }
                : { "is-primary": props.view === view, "is-quiet": props.view !== view }
            }
            aria-pressed={props.view === view}
            onClick={() => props.onView(nextView(props.view, view))}
          >
            <span class="ui-button-label">{label(view)}</span>
          </button>
        )}
      </For>
    </div>
  )
}
