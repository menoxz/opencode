/**
 * `Spinner` — l'indicateur d'« action en cours » (décision 1 de la sidebar, validée le 2026-11-03).
 *
 * Un point de couleur aurait été un second accent ; c'est le **mouvement** qui dit « ça tourne », et
 * c'est ce qui est le plus immédiatement lu comme une action en cours.
 *
 * Deux règles du dépôt s'appliquent, et elles ne sont pas décoratives :
 *  - ADR-013 §1, silence au repos : l'animation n'existe que attachée à un état qui doit finir. Ce
 *    composant n'est monté que pendant cet état, il ne « tourne » jamais à vide ;
 *  - accessibilité : `aria-hidden` sur le dessin, et un texte lisible pour la technologie d'assistance.
 *    Un lecteur d'écran n'a rien à faire d'une rotation, il a besoin de savoir que ça travaille.
 *
 * `prefers-reduced-motion` arrête la rotation : l'information reste portée par le texte accessible.
 */
export function Spinner(props: { label?: string }) {
  return (
    <span class="ui-spinner" role="status" aria-label={props.label ?? "in progress"}>
      <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
        <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-opacity="0.25" stroke-width="2" />
        <path
          d="M8 2a6 6 0 0 1 6 6"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
        />
      </svg>
    </span>
  )
}
