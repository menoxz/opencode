/**
 * Le focus **rendu** n'est pas le focus **demandé**.
 *
 * Quand une feuille se ferme, elle rend le focus à l'élément qui l'avait ouverte (`sheet.tsx`). Ce
 * focus arrive après un `Escape` ou un clic sur le voile, donc il est `:focus-visible` — indistinguable,
 * à l'écouteur près, d'une tabulation volontaire. Résultat observé le 2026-11-04 : fermer le panneau
 * « Scope to a folder » faisait apparaître l'infobulle de son bouton, sans survol, alors que l'intention
 * était de fermer un panneau, pas de lire une bulle.
 *
 * D'où ce marqueur, et rien de plus : l'horodatage d'une restitution. Les infobulles le consultent avant
 * d'ouvrir sur focus, et se taisent pendant la fenêtre courte où une restitution a eu lieu. Les survols
 * ne sont pas concernés — un pointeur qui revient sur un bouton est une intention, lui.
 *
 * Module séparé plutôt qu'un état dans `Tooltip` : la restitution est déclenchée par `Sheet`, qui ne peut
 * pas connaître les infobulles. Un fait partagé par deux composants qui s'ignorent tient dans un module.
 */

/** Fenêtre pendant laquelle un focus reçu est considéré comme rendu, et non demandé. */
const RESTORE_WINDOW_MS = 500

let restoredAt = Number.NEGATIVE_INFINITY

/** Appelé par le composant qui **rend** le focus, juste avant de le rendre. */
export function markFocusRestored() {
  restoredAt = Date.now()
}

/** Vrai pendant la fenêtre qui suit une restitution de focus. */
export function focusWasRestored() {
  return Date.now() - restoredAt < RESTORE_WINDOW_MS
}
