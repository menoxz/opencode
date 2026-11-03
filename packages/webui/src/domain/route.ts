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

export type Route = { name: "home" } | { name: "thread"; sessionId: string }

const THREAD = /^#?\/s\/([A-Za-z0-9_-]+)$/

/**
 * Lit un fragment. Tout ce qui n'est pas une route connue tombe sur l'accueil — jamais sur un écran
 * vide : une URL tronquée à la main doit ramener quelque part d'utile, pas afficher du blanc.
 *
 * **`#/archived` n'existe pas, et c'est une décision.** L'archive a été une route pendant une heure le
 * 2026-11-03, puis elle est redevenue une **feuille modale** : elle ne prend pas la place du chat, donc
 * elle n'a pas d'adresse. Une route pour une feuille donnerait deux façons d'ouvrir la même surface et
 * un bouton retour qui ferme ce qu'on croyait quitter.
 */
export function parseRoute(hash: string | undefined): Route {
  if (!hash) return { name: "home" }
  const match = THREAD.exec(hash.trim())
  if (match) return { name: "thread", sessionId: match[1] }
  return { name: "home" }
}

/** Le fragment d'une route, prêt à être affecté à `location.hash`. */
export function formatRoute(route: Route): string {
  return route.name === "thread" ? `#/s/${route.sessionId}` : "#/"
}
