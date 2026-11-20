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
 * Les libellés sont **visibles** : un pictogramme seul obligerait à deviner, et l'en-tête porte déjà un
 * bouton sans texte.
 *
 * **Pourquoi les classes `.ui-button` et non un `.thread-view`.** Ce composant est le seul du lot à
 * vivre dans l'en-tête, et `thread.css` n'est pas dans le périmètre d'écriture de L2 : réutiliser la
 * primitive (filet, rayon, hauteur, focus) ne crée aucune valeur nue et n'invente pas une seconde
 * apparence de bouton. La seule chose que le groupe doit dire, c'est qu'il est une rangée — d'où les
 * deux propriétés en ligne, sur des jetons.
 */
export function ViewSwitch(props: { view: ThreadView; onView: (view: ThreadView) => void }) {
  const copy = viewCopy()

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
            class="ui-button"
            classList={{ "is-primary": props.view === view, "is-quiet": props.view !== view }}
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
