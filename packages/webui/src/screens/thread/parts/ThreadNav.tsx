import type { ThreadView } from "../views"
import { ViewSwitch } from "./ViewSwitch"

/**
 * `ThreadNav` — la barre de navigation du fil (D-0012, décision « barre de menus unifiée »).
 *
 * **Ce qu'elle remplace.** L'en-tête portait quatre choses de natures différentes sur une seule ligne :
 * un retour, un titre, un goal et deux vues. Aucune ne se lisait comme appartenant à une même
 * commande, et le titre poussait le reste à l'extrémité droite. Ici les commandes forment **une** barre,
 * le titre reste dehors, et l'ordre suit l'usage.
 *
 * **Le goal en est sorti** (D-0015) : il est devenu une icône seule à l'extrémité droite de l'en-tête,
 * pas une vue. La barre ne garde donc que ce qui change **ce que l'écran montre** — les vues.
 *
 * **Pourquoi des `<button>` et pas `role="menubar"`.** Un `menubar` impose les flèches, un ordre de
 * tabulation et un modèle de focus qui ne sont pas implémentés ici ; l'annoncer sans les tenir serait
 * un mensonge d'accessibilité. Un `<nav>` avec des boutons `aria-pressed` dit la même chose et reste
 * vrai : Entrée et Espace fonctionnent nativement, `Tab` ne piège personne.
 *
 * La porte de vue garde sa logique d'origine (`ViewSwitch`) : la barre n'est qu'un **lieu**, elle ne
 * réimplémente aucune commande.
 */
export function ThreadNav(props: {
  sessionId: string
  /** La vue courante et sa bascule. Absentes = aucune vue à choisir (même contrat que `ViewSwitch`). */
  view?: ThreadView
  onView?: (view: ThreadView) => void
}) {
  return (
    <nav class="thread-nav" aria-label="Thread navigation">
      {/* D-0013 : le retour a quitté la barre pour ouvrir l'en-tête. D-0015 : le goal l'a quittée à son
          tour pour l'extrémité droite de l'en-tête. Ici ne restent que les vues. */}
      <ViewSwitch view={props.view ?? "conversation"} onView={(next) => props.onView?.(next)} nav />
    </nav>
  )
}
