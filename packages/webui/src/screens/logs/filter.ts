/**
 * Le filtre de lecture du journal (D-0023) — **pur**, sans Solid ni DOM.
 *
 * Il vit à côté de `model.ts` plutôt que dedans : `logRows` projette une entrée en ligne, le filtre
 * choisit quelles lignes projettent ce qu'on lit. Séparés, `model.ts` garde son plafond de 250 lignes
 * (`packages/webui/AGENTS.md`) et chaque fichier dit une seule chose.
 */

import type { LogRow } from "./model"

/** Le filtre de l'en-tête : `significant` masque l'écho de flux (`delta`), `all` ne masque rien. */
export type LogFilter = "significant" | "all"

/**
 * `delta` est le flux brut d'un texte en cours : utile pour un diagnostic, illisible pour suivre une
 * session. Le défaut le masque, et `All` reste à un clic (D-0023) : masquer n'est pas perdre.
 */
export function filterRows(rows: readonly LogRow[], filter: LogFilter): LogRow[] {
  return filter === "all" ? rows.slice() : rows.filter((row) => row.type !== "delta")
}
