/**
 * La lecture d'un **bloc de code** clôturé par ``` — extraite de `markdown.ts`, qui atteignait le
 * plafond de 250 lignes (`structure.test.ts`, ADR-014 règle 5) en accueillant les tableaux.
 *
 * L'extraction a une raison de fond, pas seulement de comptage : un bloc de code et un tableau sont
 * deux blocs à lecteur multiple qui n'ont rien en commun — l'un conserve des espaces, l'autre découpe
 * des cellules. Les garder dans la même boucle obligeait à relire trente lignes pour toucher l'un.
 */

export type CodeBlock = { kind: "code"; lang: string; text: string }

/**
 * L'ouverture **et** la fermeture d'un bloc : même expression, puisque Markdown utilise la même
 * clôture. La langue est le mot qui suit les trois accents graves (` ```ts `).
 */
export const FENCE = /^```(\w*)\s*$/

/**
 * Lit un bloc à partir de `index`, ou rend `undefined` si la ligne n'ouvre pas un bloc. Le corps
 * conserve ses espaces et ses lignes vides — c'est du code, pas de la prose : le reformater changerait
 * ce que l'utilisateur a écrit. Une clôture absente termine le bloc à la fin du texte, plutôt que de
 * perdre le contenu.
 */
export function readCodeBlock(
  lines: readonly string[],
  index: number,
): { block: CodeBlock; next: number } | undefined {
  const fence = FENCE.exec(lines[index].trim())
  if (!fence) return undefined

  const body: string[] = []
  let cursor = index + 1
  while (cursor < lines.length && !FENCE.test(lines[cursor].trim())) {
    body.push(lines[cursor])
    cursor++
  }

  return { block: { kind: "code", lang: fence[1], text: body.join("\n") }, next: cursor + 1 }
}
