/**
 * La **pile de navigation** d'un fil et la mémoire de défilement par session.
 *
 * Le fil principal reste le même composant : ouvrir un sous-agent ne crée pas une seconde fenêtre,
 * il change la session **affichée**. Deux fonctions pures suffisent à décrire cette pile, et deux
 * autres à retenir où le lecteur était — ce qui les rend éprouvables sans DOM.
 *
 * La mémoire est indexée par **session**, pas par position dans la pile : revenir au parent retrouve
 * son défilement même si l'on avait ouvert plusieurs enfants entre-temps. Un `scrollTop` non fini est
 * ignoré plutôt qu'écrit : jsdom et un élément masqué rendent `0`, et ce zéro écraserait une position
 * réelle (c'est exactement le défaut corrigé sur le retour de `Logs`, QA-2).
 */

export type NavPath = readonly string[]

/**
 * Le chemin **réel** d'une session cible, depuis la racine : chaque maillon est un descendant.
 *
 * On ne se contente pas d'empiler la session cliquée : ouvrir un petit-enfant depuis la liste doit
 * pouvoir revenir à son parent, pas sauter à la racine. Si la cible n'est pas un descendant, le chemin
 * reste vide — mieux vaut ne rien ouvrir que d'inventer une parenté.
 */
export function pathTo(
  rootId: string,
  rows: readonly { id: string; parentId?: string }[],
  id: string,
): NavPath {
  const byId = new Map(rows.map((row) => [row.id, row]))
  const chain: string[] = []
  let cursor = byId.get(id)
  const seen = new Set<string>()
  while (cursor && cursor.id !== rootId && !seen.has(cursor.id)) {
    seen.add(cursor.id)
    chain.unshift(cursor.id)
    cursor = cursor.parentId ? byId.get(cursor.parentId) : undefined
  }
  return chain
}

/** Ouvre une session enfant. Rouvrir celle déjà affichée ne fait pas grandir la pile. */
export function pushSession(path: NavPath, id: string): NavPath {
  return path.at(-1) === id ? path : [...path, id]
}

/** Revient au parent. Une pile vide reste vide : on ne remonte pas au-dessus de la racine. */
export function popSession(path: NavPath): NavPath {
  return path.length === 0 ? path : path.slice(0, -1)
}

/** La session affichée : le sommet de la pile, ou la racine quand la pile est vide. */
export function currentSession(rootId: string, path: NavPath): string {
  return path.at(-1) ?? rootId
}

/** Retient une position de lecture réelle. Rend `true` si la valeur a été écrite. */
export function rememberScroll(memory: Map<string, number>, id: string, top: number): boolean {
  if (!Number.isFinite(top)) return false
  memory.set(id, top)
  return true
}

/** La position retenue pour une session, ou `undefined` si l'on n'y est jamais retourné. */
export function recallScroll(memory: Map<string, number>, id: string): number | undefined {
  return memory.get(id)
}
