/**
 * Formatage pur d'une ligne de message ACM/1 pour le TUI — `docs/agent-groups-ux.md` §10.
 *
 * Le terminal est un autre média que le web : pas de couleur fiable, pas de clic, une largeur en
 * colonnes. Trois règles en découlent, et chacune est testable sans rendu :
 *
 *  1. la largeur se compte en **colonnes d'affichage** (`Bun.stringWidth`), pas en `length` — un
 *     caractère CJK occupe deux colonnes, un accent composé zéro ;
 *  2. l'état est un **mot** aligné à droite : il reste lisible sous `NO_COLOR` ou en monochrome ;
 *  3. la troncature ne porte que sur le texte — l'agent, l'acte et l'état ne sont jamais coupés,
 *     parce que ce sont eux qui décident.
 */

export type MessageLineInput = {
  agent: string
  /** Libellé humain de l'acte : `request`, `question`, `update`… */
  label: string
  text?: string
  /** `delivered`, `answered`, `expired`… jamais un identifiant. */
  state: string
  attention?: boolean
  /** Rafale regroupée : 3 mises à jour tiennent sur une ligne. */
  count?: number
}

export type MessageLine = {
  agent: string
  label: string
  text: string
  state: string
  attention: boolean
}

const ARROW = "→"
const ARROW_ASCII = ">"
const ELLIPSIS = "…"
const ELLIPSIS_ASCII = "~"

export function displayWidth(value: string): number {
  return typeof Bun !== "undefined" && typeof Bun.stringWidth === "function" ? Bun.stringWidth(value) : value.length
}

/** Coupe à `columns` colonnes d'affichage, marque la coupe d'un seul caractère. */
export function truncate(value: string, columns: number, ascii = false): string {
  const marker = ascii ? ELLIPSIS_ASCII : ELLIPSIS
  if (columns <= 0) return ""
  if (displayWidth(value) <= columns) return value
  const budget = columns - displayWidth(marker)
  if (budget <= 0) return marker.slice(0, Math.max(columns, 0))
  let out = ""
  for (const char of value) {
    if (displayWidth(out + char) > budget) break
    out += char
  }
  return out + marker
}

export function padRight(value: string, columns: number): string {
  const missing = columns - displayWidth(value)
  return missing > 0 ? value + " ".repeat(missing) : value
}

/** `3 updates` plutôt que trois lignes. */
export function lineLabel(input: MessageLineInput): string {
  return input.count !== undefined && input.count > 1 ? `${input.count} updates` : input.label
}

export function messageLine(input: MessageLineInput): MessageLine {
  return {
    agent: input.agent,
    label: lineLabel(input),
    text: input.text?.trim() ? input.text.trim() : "no text",
    state: input.state,
    attention: input.attention === true,
  }
}

/**
 * La ligne complète, exactement `width` colonnes.
 *
 * Gabarit : `→ agent label · texte…                                  delivered ?`
 * L'état (et le `?` d'une question sans réponse) est collé au bord droit : une colonne d'états qui
 * danse est illisible.
 */
export function formatMessageLine(input: MessageLineInput, width: number, options: { ascii?: boolean } = {}): string {
  const line = messageLine(input)
  const arrow = options.ascii ? ARROW_ASCII : ARROW
  const flag = line.attention ? " ?" : ""
  const right = `${line.state}${flag}`
  const groom = `${arrow} ${line.agent} ${line.label} · `
  const available = Math.max(width - displayWidth(groom) - displayWidth(right) - 1, 4)
  const body = truncate(line.text, available, options.ascii)
  const left = groom + body
  return padRight(left, Math.max(width - displayWidth(right), displayWidth(left))) + right
}

/** Résumé d'une rafale d'agents : `2 working · 1 needs answer · 6 total`. */
export function formatAgentsSummary(input: { working: number; attention: number; total: number }): string {
  const head = input.working > 0 ? `${input.working} working` : "all idle"
  const parts = [head]
  if (input.attention > 0) parts.push(`${input.attention} needs answer`)
  parts.push(`${input.total} total`)
  return parts.join(" · ")
}
