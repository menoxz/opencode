/**
 * La découpe d'un texte **en cours de frappe** en deux parties, pour ne pas re-parser tout le texte à
 * chaque token.
 *
 * Le problème mesuré (relevé du 2026-11-08) : `ui/Markdown` appelle `markdown(props.text)` à chaque
 * changement de la chaîne, sans mémo (`Markdown.tsx:18`). Pendant un stream, la chaîne change à chaque
 * token ; une réponse de 5 000 caractères re-parse donc 5 000 caractères pour chacun de ses ~100
 * deltas, soit un coût qui croît avec le **carré** de la longueur.
 *
 * La découpe : tout ce qui est **avant la dernière frontière de paragraphe** ne bouge plus jamais —
 * c'est du texte publié. Seule la queue, par construction courte (un paragraphe en cours), est
 * re-parsée. Le coût devient linéaire en longueur, fois le nombre de paragraphes.
 *
 * Deux règles, et elles suffisent :
 *  1. **on ne coupe qu'à une ligne vide** (`\n\n`) — un paragraphe à moitié écrit changerait de forme à
 *     chaque token, ce qui reviendrait à tout re-parser ;
 *  2. **on ne coupe jamais dans un bloc de code** — couper au milieu d'une clôture ``` produirait deux
 *     blocs dont aucun n'est fermé, donc deux rendus faux (le texte brut d'un côté, l'ouverture de
 *     l'autre).
 */
export type TextCut = { stable: string; tail: string }

/** `true` si la chaîne laisse une clôture de code ouverte. */
function openFence(text: string): boolean {
  // Une clôture est une ligne qui commence par trois backticks ; leur nombre impair veut dire qu'un
  // bloc est encore ouvert. Volontairement simple : c'est la même règle que le parseur de blocs.
  return (text.match(/^```/gm) ?? []).length % 2 === 1
}

/**
 * Coupe `text` à la dernière frontière de paragraphe située **hors** d'un bloc de code.
 * Sans frontière valable, tout est queue : rien n'est encore publiable.
 */
export function splitStable(text: string): TextCut {
  let index = text.lastIndexOf("\n\n")
  while (index >= 0) {
    const candidate = text.slice(0, index)
    if (!openFence(candidate)) {
      return { stable: candidate, tail: text.slice(index + 2) }
    }
    index = text.lastIndexOf("\n\n", index - 1)
  }
  return { stable: "", tail: text }
}
