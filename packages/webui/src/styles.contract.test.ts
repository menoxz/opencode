import { readdirSync, readFileSync, statSync } from "node:fs"
import { resolve } from "node:path"
import { describe, expect, test } from "vitest"

/**
 * Le contrat des **valeurs littérales** — le chaînon manquant d'ADR-011, et l'étape 1 d'ADR-014.
 *
 * Le contrat de valeurs (`tokens.test.ts`) impose que les jetons forment un ensemble fermé. Il ne
 * pouvait pas voir le défaut mesuré le 2026-11-03 : **61 rayons littéraux** qui contournaient les
 * jetons, une déclaration `font-size: 0.9em` produisant les deux tailles fractionnaires relevées à
 * l'écran (12,6 et 11,7 px), et **102 couleurs écrites en dur** dont un second rouge (`#f85149`) et
 * un second bleu (`#4c8dff`).
 *
 * Un jeton que rien n'oblige à utiliser n'est pas un contrat, c'est une suggestion. Ces tests
 * inversent la charge : c'est la valeur littérale qui échoue, pas le jeton qui doit être respecté.
 *
 * Règle de partage : les valeurs nues n'ont le droit d'exister que dans un bloc `:root`, où elles
 * sont **définies une fois et nommées**. Partout ailleurs, on référence.
 */
/**
 * Tous les CSS du paquet, pas seulement `styles.css` : une primitive de `ui/` porte ses propres
 * règles, et un contrat qui ne lirait que le fichier historique laisserait la porte ouverte
 * exactement là où les nouvelles surfaces naissent.
 */
function cssFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = resolve(dir, entry)
    if (statSync(full).isDirectory()) cssFiles(full, out)
    else if (entry.endsWith(".css")) out.push(full)
  }
  return out
}

const SOURCES = cssFiles(resolve(process.cwd(), "src"))
if (SOURCES.length === 0) throw new Error("aucun CSS trouvé : le contrat ne balaie rien")
const CSS = SOURCES.map((file) => readFileSync(file, "utf8")).join("\n")

/** Retire les blocs `:root { … }` (accolades équilibrées) : c'est le seul endroit où une valeur vit. */
function outsideRoot(css: string): string {
  let out = ""
  let index = 0
  while (index < css.length) {
    const start = css.indexOf(":root", index)
    if (start === -1) {
      out += css.slice(index)
      break
    }
    out += css.slice(index, start)
    const open = css.indexOf("{", start)
    if (open === -1) break
    let depth = 0
    let cursor = open
    for (; cursor < css.length; cursor++) {
      if (css[cursor] === "{") depth++
      else if (css[cursor] === "}") {
        depth--
        if (depth === 0) break
      }
    }
    out += "\n/* :root retiré */\n"
    index = cursor + 1
  }
  return out
}

const RULES = outsideRoot(CSS)

/** Les propriétés qui portent une couleur : une valeur nue y est un choix local, pas un système. */
const COLOR_PROPERTY =
  /^\s*(?:color|background|background-color|border-color|border-top-color|border-bottom-color|border-left-color|border-right-color|outline-color|fill|stroke|box-shadow|text-decoration-color|caret-color|accent-color)\s*:\s*([^;]+);/gm

const ALLOWED_COLOR = /^(?:none|inherit|transparent|currentColor|unset|initial|auto)$/i

describe("contrat des valeurs littérales (ADR-014, étape 1)", () => {
  test("aucune couleur littérale hors de :root", () => {
    const offenders: string[] = []
    for (const match of RULES.matchAll(COLOR_PROPERTY)) {
      const value = match[1].trim()
      if (ALLOWED_COLOR.test(value)) continue
      if (value.startsWith("var(")) continue
      // Un dégradé ou une ombre composée reste valide s'il ne contient aucune valeur nue.
      if (!/#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/.test(value)) continue
      offenders.push(`${match[0].trim().replace(/\s+/g, " ")}`)
    }
    expect(offenders).toEqual([])
  })

  test("aucun rayon littéral hors de :root", () => {
    const offenders = [...RULES.matchAll(/^\s*border-radius\s*:\s*([^;]+);/gm)]
      .map((match) => match[1].trim())
      .filter((value) => value !== "0" && value !== "0px" && !value.startsWith("var("))
    expect(offenders).toEqual([])
  })

  test("aucune taille de police littérale hors de :root", () => {
    const offenders = [...RULES.matchAll(/^\s*font-size\s*:\s*([^;]+);/gm)]
      .map((match) => match[1].trim())
      .filter((value) => !value.startsWith("var(--fs-") && value !== "0" && !/^(?:inherit|unset|initial)$/.test(value))
    expect(offenders).toEqual([])
  })

  /**
   * Le contrôle qui aurait attrapé `var(--fam-error, #f85149)` : un jeton référencé mais jamais
   * défini. Le repli masquait l'absence, et la couleur du repli était la cinquième teinte de l'écran.
   */
  test("tout jeton référencé est défini", () => {
    const defined = new Set([...CSS.matchAll(/(--[a-z0-9-]+)\s*:/gi)].map((match) => match[1]))
    const used = new Set([...CSS.matchAll(/var\(\s*(--[a-z0-9-]+)/gi)].map((match) => match[1]))
    const missing = [...used].filter((name) => !defined.has(name)).sort()
    expect(missing).toEqual([])
  })

  /**
   * Le plafond chromatique. Une couleur de famille d'outil teinte **une icône** ; une couleur d'état
   * dit **un résultat**. Ce qui est interdit, c'est une teinte posée sur du texte ou une surface :
   * c'est ce qui faisait cohabiter cinq accents au même poids (relevé : orange, vert, rouge, bleu,
   * gris-bleu). Le test refuse une couleur chromatique sur un texte qui n'est pas un état.
   */
  test("les teintes de famille ne touchent jamais un texte", () => {
    const offenders = [...RULES.matchAll(/^\s*color\s*:\s*var\(\s*--fam-[a-z]+\s*\);/gm)].map((match) =>
      match[0].trim().replace(/\s+/g, " "),
    )
    expect(offenders).toEqual([])
  })
})
