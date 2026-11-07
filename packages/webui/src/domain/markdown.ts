/**
 * Le découpage Markdown — **pur**, sans DOM.
 *
 * Le besoin : ce qu'on écrit dans le compositeur doit s'afficher proprement en Markdown. Un éditeur
 * WYSIWYG demanderait une dépendance de plusieurs centaines de kilo-octets et un modèle de document ; ce
 * qu'on veut est plus modeste — reconnaître ce que les gens tapent réellement dans une demande d'agent :
 * titres, listes, blocs de code, gras, code en ligne, liens, citations.
 *
 * Deux règles non négociables :
 *  - **Jamais de HTML.** Le rendu (`ui/Markdown.tsx`) construit des nœuds Solid, pas des chaînes : un
 *    `<script>` tapé dans le champ s'affiche comme du texte. C'est ce qui rend un rendu maison
 *    acceptable là où `innerHTML` ne le serait pas.
 *  - **Un bloc par ligne vide ou par changement de nature.** Pas de CommonMark complet : un agent écrit
 *    des listes et du code, rarement des tableaux à quinze colonnes. Ce qui n'est pas reconnu reste du
 *    texte, ce qui est toujours lisible.
 */

import { FENCE, readCodeBlock } from "./markdown-code"
import { parseTable, type TableBlock } from "./markdown-table"

export type Span =
  | { kind: "text"; text: string }
  | { kind: "code"; text: string }
  | { kind: "strong"; text: string }
  | { kind: "em"; text: string }
  | { kind: "link"; text: string; href: string }
  /** Une pièce jointe citée dans le texte (`[[photo.png]]`) : rendue en pastille, jamais en texte. */
  | { kind: "attach"; name: string }

export type Block =
  | { kind: "heading"; level: number; spans: Span[] }
  | { kind: "paragraph"; spans: Span[] }
  | { kind: "code"; lang: string; text: string }
  | { kind: "list"; ordered: boolean; items: Span[][] }
  | { kind: "quote"; blocks: Block[] }
  | { kind: "rule" }
  | TableBlock

const HEADING = /^(#{1,6})\s+(.*)$/
const RULE = /^(?:---+|\*\*\*+)$/
const BULLET = /^[-*]\s+(.*)$/
const NUMBERED = /^(\d+)[.)]\s+(.*)$/
const QUOTE = /^>\s?(.*)$/

/** Découpe une ligne de texte en fragments. `code` d'abord : dans `` `a**b**` `` rien d'autre ne compte. */
export function inline(input: string): Span[] {
  const spans: Span[] = []
  let rest = input

  const push = (kind: Span["kind"], text: string, href?: string) => {
    if (text.length === 0) return
    if (kind === "link") {
      spans.push({ kind, text, href: href ?? "" })
      return
    }
    if (kind === "attach") {
      spans.push({ kind, name: text })
      return
    }
    // Deux fragments de texte contigus n'en font qu'un : sans ça, un délimiteur non fermé laissait
    // « un » puis « `orphelin » dans deux spans, ce qui n'est pas faux mais complique tout rendu qui
    // mesure ou souligne le texte.
    const last = spans[spans.length - 1]
    if (kind === "text" && last && last.kind === "text") {
      spans[spans.length - 1] = { kind: "text", text: last.text + text }
      return
    }
    spans.push({ kind, text } as Span)
  }

  while (rest.length > 0) {
    const code = rest.indexOf("`")
    const bold = rest.indexOf("**")
    const italic = rest.search(/(?<!\*)\*(?!\*)/)
    const link = rest.indexOf("[")
    const next = [code, bold, italic, link].filter((index) => index >= 0).sort((a, b) => a - b)[0]

    if (next === undefined) {
      push("text", rest)
      break
    }

    push("text", rest.slice(0, next))

    if (next === code) {
      const close = rest.indexOf("`", code + 1)
      if (close < 0) {
        push("text", rest.slice(code))
        break
      }
      push("code", rest.slice(code + 1, close))
      rest = rest.slice(close + 1)
      continue
    }

    if (next === bold) {
      const close = rest.indexOf("**", bold + 2)
      if (close < 0) {
        push("text", rest.slice(bold))
        break
      }
      push("strong", rest.slice(bold + 2, close))
      rest = rest.slice(close + 2)
      continue
    }

    if (next === link) {
      // `[[nom]]` : une pièce jointe citée dans le texte, reconnue **avant** tout lien. Un nom de
      // fichier peut contenir `](` — sans ce test, `[[a](b.png]]` produirait un lien d'apparence
      // valide vers une URL qui n'existe pas.
      if (rest.startsWith("[[", link)) {
        const attached = rest.indexOf("]]", link + 2)
        if (attached < 0) {
          push("text", rest.slice(link))
          break
        }
        push("attach", rest.slice(link + 2, attached))
        rest = rest.slice(attached + 2)
        continue
      }
      const label = rest.indexOf("](", link)
      const close = label < 0 ? -1 : rest.indexOf(")", label + 2)
      if (label < 0 || close < 0) {
        push("text", rest.slice(link))
        break
      }
      push("link", rest.slice(link + 1, label), rest.slice(label + 2, close))
      rest = rest.slice(close + 1)
      continue
    }

    // Italique : une seule étoile, fermeture sur la suivante.
    const close = rest.indexOf("*", italic + 1)
    if (close < 0) {
      push("text", rest.slice(italic))
      break
    }
    push("em", rest.slice(italic + 1, close))
    rest = rest.slice(close + 1)
  }

  return spans
}

/** Découpe un document en blocs. Les lignes vides séparent, sauf dans un bloc de code ou une liste. */
export function markdown(input: string): Block[] {
  const blocks: Block[] = []
  const lines = input.replace(/\r\n/g, "\n").split("\n")
  let index = 0

  const readQuote = (start: number): { blocks: Block[]; next: number } => {
    const collected: string[] = []
    let cursor = start
    while (cursor < lines.length) {
      const match = QUOTE.exec(lines[cursor])
      if (!match) break
      collected.push(match[1])
      cursor++
    }
    return { blocks: markdown(collected.join("\n")), next: cursor }
  }

  const readList = (start: number): { blocks: Block[]; next: number } => {
    const ordered = NUMBERED.test(lines[start])
    const items: Span[][] = []
    let cursor = start
    while (cursor < lines.length) {
      const line = lines[cursor]
      const match = ordered ? NUMBERED.exec(line) : BULLET.exec(line)
      if (!match) break
      items.push(inline((ordered ? match[2] : match[1]).trim()))
      cursor++
    }
    return { blocks: [{ kind: "list", ordered, items }], next: cursor }
  }

  while (index < lines.length) {
    const line = lines[index]

    if (line.trim().length === 0) {
      index++
      continue
    }

    const code = readCodeBlock(lines, index)
    if (code) { blocks.push(code.block); index = code.next; continue }

    const heading = HEADING.exec(line)
    if (heading) {
      blocks.push({ kind: "heading", level: heading[1].length, spans: inline(heading[2].trim()) })
      index++
      continue
    }

    if (RULE.test(line.trim())) {
      blocks.push({ kind: "rule" })
      index++
      continue
    }

    if (QUOTE.test(line)) {
      const quoted = readQuote(index)
      blocks.push({ kind: "quote", blocks: quoted.blocks })
      index = quoted.next
      continue
    }

    if (BULLET.test(line) || NUMBERED.test(line)) {
      const list = readList(index)
      blocks.push(...list.blocks)
      index = list.next
      continue
    }

    // Tableau : exige sa ligne de séparation, donc il passe avant le paragraphe.
    const table = parseTable(lines, index, inline)
    if (table) { blocks.push(table.block); index = table.next; continue }

    // Paragraphe : jusqu'à la ligne vide ou au bloc suivant.
    const paragraph: string[] = []
    let cursor = index
    while (cursor < lines.length) {
      const current = lines[cursor]
      if (
        current.trim().length === 0 ||
        FENCE.test(current.trim()) ||
        HEADING.test(current) ||
        RULE.test(current.trim()) ||
        QUOTE.test(current) ||
        BULLET.test(current) ||
        NUMBERED.test(current)
      ) {
        break
      }
      paragraph.push(current.trim())
      cursor++
    }
    blocks.push({ kind: "paragraph", spans: inline(paragraph.join(" ")) })
    index = cursor
  }

  return blocks
}
