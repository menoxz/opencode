/**
 * La navigation au clavier dans une liste de lignes — **pure**, testable sans DOM.
 *
 * Pourquoi elle existe : un rail de 25 sessions est fait de 25 lignes interactives, donc de 25 arrêts
 * de tabulation. Parcourir devient une corvée, et c'est exactement le défaut qui rend une interface
 * « peu maniable ». Le modèle est celui des listes ARIA : **un seul** arrêt de tabulation, les flèches
 * déplacent le focus, `Home` et `End` vont aux extrémités.
 *
 * Ce fichier ne touche pas au DOM : il rend le prochain index, ou `undefined` quand la touche ne
 * déplace rien (la touche appartient alors au champ ou à la page).
 */

export type NavKey = "ArrowDown" | "ArrowUp" | "Home" | "End" | "PageDown" | "PageUp"

const NAV_KEYS: readonly string[] = ["ArrowDown", "ArrowUp", "Home", "End", "PageDown", "PageUp"]

export function isNavKey(key: string): key is NavKey {
  return NAV_KEYS.includes(key)
}

/**
 * L'index suivant, borné. Un déplacement demandé au-delà du dernier élément **reste** sur le dernier :
 * une liste ne boucle pas, sinon on ne sait plus si l'on est au début ou à la fin.
 */
export function nextIndex(current: number, count: number, key: NavKey, page: number = 5): number | undefined {
  if (count <= 0) return undefined
  const clamp = (value: number) => Math.max(0, Math.min(count - 1, value))
  switch (key) {
    case "ArrowDown":
      return clamp((current < 0 ? -1 : current) + 1)
    case "ArrowUp":
      return clamp((current <= 0 ? 1 : current) - 1)
    case "Home":
      return 0
    case "End":
      return count - 1
    case "PageDown":
      return clamp((current < 0 ? 0 : current) + page)
    case "PageUp":
      return clamp((current < 0 ? 0 : current) - page)
    default:
      return undefined
  }
}

/** Le seul index tabulable : celui qui a le focus, ou le premier de la liste. */
export function tabbableIndex(current: number, count: number): number {
  if (count <= 0) return -1
  return current >= 0 && current < count ? current : 0
}
