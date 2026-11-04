/**
 * Les `@`-mentions de fichiers — **pur**, testable sans DOM.
 *
 * C'est la seconde fonctionnalité universelle relevée dans les composeurs d'agents (voir le digest de
 * référence : Claude Code, Zed, Copilot, Cline la proposent tous). Elle répond à un besoin que les
 * pièces jointes ne couvrent pas : **citer** un chemin sans le lire, pour que l'agent décide lui-même
 * de l'ouvrir. Une pièce jointe envoie le contenu ; une mention envoie le nom.
 *
 * Trois règles, et c'est tout :
 *  - la mention en cours est le **dernier** `@` de la saisie, suivi de caractères sans espace ;
 *  - à la validation, le mot en cours est remplacé par le chemin, **avec une espace après** — sinon on
 *    colle le mot suivant au chemin ;
 *  - une mention fermée (suivie d'une espace) n'ouvre plus de liste : `@src/a.ts ` ne relance pas la
 *    complétion quand on continue à écrire.
 */

export type MentionState = {
  /** Ce qui est tapé après le `@`, sans espace. Vide quand on vient de taper `@`. */
  query: string
  /** Position du `@` dans le texte, pour savoir quoi remplacer. */
  start: number
}

/**
 * La mention en cours, ou `undefined`.
 *
 * Le `@` doit être en début de saisie ou précédé d'une espace : sinon `mail@exemple` ouvrirait une
 * liste de fichiers au milieu d'une adresse électronique.
 */
export function mentionState(text: string): MentionState | undefined {
  for (let index = text.length - 1; index >= 0; index -= 1) {
    if (text[index] !== "@") continue
    const before = index === 0 ? " " : text[index - 1]
    if (!/\s/.test(before)) continue
    const query = text.slice(index + 1)
    if (/\s/.test(query)) return undefined
    return { query, start: index }
  }
  return undefined
}

/**
 * Les entrées qui correspondent, bornées à `limit`.
 *
 * Correspondance : **préfixe du nom** d'abord, puis sous-chaîne du chemin. C'est ce qu'on attend d'une
 * complétion de fichier — taper `co` propose `composer.tsx` avant `src/screens/composer.tsx` — et
 * l'ordre est stable pour une même requête, sinon la liste danserait à chaque frappe.
 */
export function filterMentions<T extends { name: string; path: string }>(
  entries: readonly T[],
  query: string,
  limit = 8,
): T[] {
  const needle = query.toLowerCase()
  const scored: Array<{ entry: T; rank: number }> = []
  for (const entry of entries) {
    const name = entry.name.toLowerCase()
    const path = entry.path.toLowerCase()
    if (needle.length === 0) scored.push({ entry, rank: 2 })
    else if (name.startsWith(needle)) scored.push({ entry, rank: 0 })
    else if (name.includes(needle)) scored.push({ entry, rank: 1 })
    else if (path.includes(needle)) scored.push({ entry, rank: 2 })
  }
  return scored
    .sort((a, b) => (a.rank === b.rank ? a.entry.name.localeCompare(b.entry.name) : a.rank - b.rank))
    .slice(0, limit)
    .map((item) => item.entry)
}

/** Remplace la mention en cours par le chemin choisi, et laisse une espace pour continuer d'écrire. */
export function applyMention(text: string, state: MentionState, path: string): string {
  const head = text.slice(0, state.start)
  const tail = text.slice(state.start + 1 + state.query.length)
  const inserted = `${path} `
  return `${head}${inserted}${tail.replace(/^\s+/, "")}`
}
