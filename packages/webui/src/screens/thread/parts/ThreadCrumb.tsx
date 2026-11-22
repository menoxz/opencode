import { Show } from "solid-js"

/**
 * `ThreadCrumb` — où l'on est dans la hiérarchie, et le retour d'un seul geste.
 *
 * Le fil principal sert **tous** les agents (D-0027) : sans repère, ouvrir un sous-agent ferait
 * disparaître le titre du parent sans dire d'où l'on vient. Le fil d'Ariane nomme donc le parent et
 * l'enfant, et son bouton revient au parent — pas à l'accueil, qui est le geste de l'en-tête.
 *
 * Il n'existe que hors de la racine : sur la session qui orchestre, il n'y a rien à remonter, et une
 * barre vide au repos serait exactement le chrome que la feuille évite.
 */
export function ThreadCrumb(props: {
  parent: string
  child: string
  onBack: () => void
}) {
  return (
    <Show when={props.child.length > 0}>
      <nav class="thread-crumb" aria-label="Agent hierarchy">
        <button type="button" class="thread-crumb-back" onClick={() => props.onBack()}>
          ← {props.parent}
        </button>
        <span class="thread-crumb-sep" aria-hidden="true">
          ›
        </span>
        <span class="thread-crumb-current" aria-current="page">
          {props.child}
        </span>
      </nav>
    </Show>
  )
}
