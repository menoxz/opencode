import type { Span } from "./markdown"

/**
 * Le parsing d'un **tableau** Markdown — extrait de `markdown.ts`, qui était à 247 lignes pour un
 * plafond de 250 (`structure.test.ts`, ADR-014 règle 5). Un tableau est un bloc à part entière, il a
 * donc son module.
 *
 * La forme reconnue est celle que produit réellement un modèle :
 *
 * ```
 * | outil   | état  | durée |
 * |---------|:-----:|------:|
 * | `bash`  | done  | 42ms  |
 * | `edit`  | failed| 9ms   |
 * ```
 *
 * Trois décisions, et leurs raisons :
 *  - **`inline` est reçu en paramètre**, jamais importé : l'inline Markdown vit dans `markdown.ts`, qui
 *    appellera ce module — l'importer ici créerait un cycle de dépendances ;
 *  - **un tableau exige sa ligne de séparation** : sans elle, un paragraphe contenant des `|` (du code
 *    cité, un `a | b` littéral) serait pris pour un tableau et rendu en cellules, ce qui abîmerait du
 *    texte courant ;
 *  - **l'alignement vient des deux-points** (`:---`, `:---:`, `---:`), comme la spécification ; il est
 *    porté par le bloc et non par la cellule, pour que le rendu aligne la colonne entière.
 */

/** `left` (`:---`), `center` (`:---:`), `right` (`---:`), ou `undefined` (défaut du document). */
export type TableAlign = "left" | "center" | "right" | undefined

export type TableBlock = {
  kind: "table"
  align: TableAlign[]
  head: Span[][]
  rows: Span[][][]
}

/** Une cellule de séparation : au moins un tiret, un deux-points facultatif de chaque côté. */
const SEPARATOR = /^:?-+:?$/

function splitRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "")
  return trimmed.split("|").map((cell) => cell.trim())
}

function alignment(cell: string): TableAlign {
  const left = cell.startsWith(":")
  const right = cell.endsWith(":")
  if (left && right) return "center"
  if (right) return "right"
  if (left) return "left"
  return undefined
}

/**
 * Lit un tableau à partir de `index`, ou rend `undefined` si ce n'en est pas un. Ne modifie rien :
 * `next` est l'index qui suit le dernier corps consommé, et l'appelant décide de l'assigner.
 */
export function parseTable(
  lines: readonly string[],
  index: number,
  inline: (text: string) => Span[],
): { block: TableBlock; next: number } | undefined {
  const head = lines[index]
  const separator = lines[index + 1]
  if (head === undefined || separator === undefined) return undefined
  if (!head.includes("|") || !separator.includes("|")) return undefined

  const marks = splitRow(separator)
  if (marks.length === 0 || !marks.every((cell) => SEPARATOR.test(cell))) return undefined

  const rows: Span[][][] = []
  let cursor = index + 2
  while (cursor < lines.length && lines[cursor].trim().length > 0 && lines[cursor].includes("|")) {
    rows.push(splitRow(lines[cursor]).map(inline))
    cursor++
  }

  return {
    block: { kind: "table", align: marks.map(alignment), head: splitRow(head).map(inline), rows },
    next: cursor,
  }
}
