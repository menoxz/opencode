import { Icon } from "../../../ui/icons"
import type { ThreadView } from "../views"
import { GoalControl } from "./GoalControl"
import { ViewSwitch } from "./ViewSwitch"

/**
 * `ThreadNav` — la barre de navigation du fil (D-0012, décision « barre de menus unifiée »).
 *
 * **Ce qu'elle remplace.** L'en-tête portait quatre choses de natures différentes sur une seule ligne :
 * un retour, un titre, un goal et deux vues. Aucune ne se lisait comme appartenant à une même
 * commande, et le titre poussait le reste à l'extrémité droite. Ici les commandes forment **une** barre,
 * le titre reste dehors, et l'ordre suit l'usage : sortir, régler l'objectif, changer de vue.
 *
 * **Pourquoi des `<button>` et pas `role="menubar"`.** Un `menubar` impose les flèches, un ordre de
 * tabulation et un modèle de focus qui ne sont pas implémentés ici ; l'annoncer sans les tenir serait
 * un mensonge d'accessibilité. Un `<nav>` avec des boutons `aria-pressed` dit la même chose et reste
 * vrai : Entrée et Espace fonctionnent nativement, `Tab` ne piège personne.
 *
 * Le goal et la porte de vue gardent leur logique d'origine (`GoalControl`, `ViewSwitch`) : la barre
 * n'est qu'un **lieu**, elle ne réimplémente aucune commande.
 */
export function ThreadNav(props: {
  sessionId: string
  onBack: () => void
  /** La vue courante et sa bascule. Absentes = aucune vue à choisir (même contrat que `ViewSwitch`). */
  view?: ThreadView
  onView?: (view: ThreadView) => void
}) {
  return (
    <nav class="thread-nav" aria-label="Thread navigation">
      {/* `Home` plutôt que `Back` : le geste ramène à l'accueil de l'écran, pas à une page précédente. */}
      <button type="button" class="thread-nav-item" onClick={() => props.onBack()}>
        <Icon name="back" size={16} />
        <span>Home</span>
      </button>

      <GoalControl sessionId={props.sessionId} nav />

      <ViewSwitch view={props.view ?? "conversation"} onView={(next) => props.onView?.(next)} nav />
    </nav>
  )
}
