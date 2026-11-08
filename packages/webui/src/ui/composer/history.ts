/**
 * Le rappel des prompts précédents dans le champ — la partie **pure**, sans DOM.
 *
 * Convention (demande du 2026-11-08) : `↑` remonte l'historique, `↓` redescend. `index` compte à
 * rebours depuis le plus récent : `0` = dernier prompt envoyé, `-1` = pas de rappel (on écrit du neuf).
 *
 * Deux propriétés qui font qu'un rappel est utilisable plutôt qu'agaçant :
 *  1. **le brouillon est conservé** — commencer à écrire, remonter, puis redescendre rend ce qu'on
 *     était en train d'écrire ; perdre une saisie en explorant l'historique est la faute classique ;
 *  2. **on ne sort jamais de l'historique** — `↑` au plus ancien reste sur le plus ancien, `↓` sur le
 *     brouillon. Une navigation qui déborde en effaçant le champ fait perdre le fil.
 */
export type RecallState = {
  /** `-1` : pas de rappel, le champ montre le brouillon. */
  index: number
  /** Le texte présent dans le champ avant le premier `↑`. */
  draft: string
}

export const NO_RECALL: RecallState = { index: -1, draft: "" }

/** L'historique est chronologique (du plus ancien au plus récent). */
function at(history: readonly string[], index: number): string {
  return history[history.length - 1 - index] ?? ""
}

/** `↑` : le prompt précédent, ou le brouillon si l'historique est vide. */
export function older(
  state: RecallState,
  history: readonly string[],
  current: string,
): { state: RecallState; text: string } {
  if (history.length === 0) return { state, text: current }
  const draft = state.index === -1 ? current : state.draft
  const index = Math.min(history.length - 1, state.index + 1)
  return { state: { index, draft }, text: at(history, index) }
}

/** `↓` : le prompt suivant, puis le brouillon quand on dépasse le plus récent. */
export function newer(state: RecallState, history: readonly string[], _current: string): { state: RecallState; text: string } {
  if (state.index <= 0) return { state: NO_RECALL, text: state.draft }
  const index = state.index - 1
  return { state: { index, draft: state.draft }, text: at(history, index) }
}

/**
 * Les prompts **utilisateur** d'une session, dans l'ordre, pour alimenter l'historique.
 *
 * Le texte vide est écarté : un tour utilisateur qui ne portait qu'une pièce jointe ne doit pas
 * remonter une ligne blanche dans le champ, ce qui se lirait comme un rappel cassé.
 */
export function promptHistory(texts: readonly string[]): string[] {
  const out: string[] = []
  for (const text of texts) {
    const trimmed = text.trim()
    if (trimmed.length > 0) out.push(trimmed)
  }
  return out
}
