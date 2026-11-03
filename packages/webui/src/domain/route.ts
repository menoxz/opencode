/**
 * Le routage par **fragment** — `#/s/<sessionID>`.
 *
 * Pourquoi le fragment et pas un chemin (`/s/<id>`) : le build est un fichier statique servi par
 * Vite en développement et par le binaire en production. Un chemin profond exigerait un repli
 * serveur (`try_files … /index.html`) que nous ne contrôlons pas dans le second cas — la page
 * rendrait un 404 au rechargement. Le fragment n'a pas ce problème, fonctionne sans dépendance, et
 * donne quand même ce qui compte : une URL partageable, le bouton retour, et le rechargement.
 *
 * Ce fichier est **pur** : il ne lit ni `window` ni `location`. C'est la coquille qui lui passe la
 * chaîne, ce qui rend le routage testable sans DOM.
 */

export type Route = { name: "home" } | { name: "thread"; sessionId: string } | { name: "archived" }

const THREAD = /^#?\/s\/([A-Za-z0-9_-]+)$/
/**
 * L'archive est une **adresse**, pas un panneau : `#/archived`.
 *
 * Elle a gagné le droit d'être une route le jour où les dossiers archivés ont quitté la sidebar. Un
 * état qui n'a plus aucune entrée visible ne s'atteint plus par un signal interne : il lui faut une
 * URL qu'on puisse mettre en favori, recharger, et partager — c'est exactement ce que la feuille
 * modale ne savait pas faire.
 */
const ARCHIVED = /^#?\/archived\/?$/

/**
 * Lit un fragment. Tout ce qui n'est pas une route connue tombe sur l'accueil — jamais sur un écran
 * vide : une URL tronquée à la main doit ramener quelque part d'utile, pas afficher du blanc.
 */
export function parseRoute(hash: string | undefined): Route {
  if (!hash) return { name: "home" }
  const trimmed = hash.trim()
  if (ARCHIVED.test(trimmed)) return { name: "archived" }
  const match = THREAD.exec(trimmed)
  if (match) return { name: "thread", sessionId: match[1] }
  return { name: "home" }
}

/** Le fragment d'une route, prêt à être affecté à `location.hash`. */
export function formatRoute(route: Route): string {
  if (route.name === "thread") return `#/s/${route.sessionId}`
  return route.name === "archived" ? "#/archived" : "#/"
}
