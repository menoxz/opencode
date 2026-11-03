import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { describe, expect, test } from "vitest"

/**
 * Le contrat de valeurs (ADR-011), tenu par un test plutôt que par un commentaire.
 *
 * Un ensemble **fermé** est ce qui distingue une échelle d'un choix local. Avant ce contrat,
 * `styles.css` portait 447 déclarations d'espacement sur 24 valeurs distinctes et 82 rayons sur 13
 * valeurs : à ce point, aucune règle ne pouvait dire laquelle était juste. Le test ne juge pas le
 * goût — il refuse seulement qu'une valeur nouvelle entre sans être nommée ici.
 *
 * Même règle que pour les permissions et les tâches : une règle sans artefact dérive.
 */
const SPACE = [0, 2, 4, 8, 12, 16, 24, 32, 48]
const RADIUS = [0, 4, 8, 12, 999]

/**
 * Le fichier est lu par **chemin**, pas par `import.meta.url` : sous jsdom, l'URL du module de test
 * n'a pas le schéma `file` et `fileURLToPath` lève « The URL must be of scheme file ». Le script
 * `test` s'exécute depuis `packages/webui`, d'où `src/styles.css`.
 */
const CSS = readFileSync(resolve(process.cwd(), "src/tokens.css"), "utf8")

/** Une déclaration d'espacement : `padding`, `margin`, `gap` et leurs variantes par côté. */
const SPACING = /^\s*(?:padding|margin|gap|row-gap|column-gap)(?:-[a-z]+)?\s*:\s*([^;]+);/gm
/** Un rayon. `50%` et `999px` sont admis : l'un fait un cercle, l'autre une pilule. */
const RADIUS_DECL = /^\s*border-radius\s*:\s*([^;]+);/gm
const PX = /(-?\d+(?:\.\d+)?)px/g

/** Les valeurs en px d'une déclaration, négatifs exclus : ce sont des corrections optiques. */
function pxValues(declaration: string): number[] {
  const values: number[] = []
  for (const match of declaration.matchAll(PX)) {
    const value = Number(match[1])
    if (value < 0) continue
    values.push(value)
  }
  return values
}

function declarations(pattern: RegExp): string[] {
  return [...CSS.matchAll(pattern)].map((match) => match[1])
}

describe("contrat de valeurs", () => {
  test("aucun espacement hors échelle", () => {
    const offenders = declarations(SPACING)
      .flatMap((declaration) => pxValues(declaration).map((value) => ({ declaration: declaration.trim(), value })))
      .filter((entry) => !SPACE.includes(entry.value))
      .map((entry) => `${entry.value}px dans « ${entry.declaration} »`)
    expect(offenders).toEqual([])
  })

  test("aucun rayon hors échelle", () => {
    const offenders = declarations(RADIUS_DECL)
      .flatMap((declaration) => pxValues(declaration).map((value) => ({ declaration: declaration.trim(), value })))
      .filter((entry) => !RADIUS.includes(entry.value))
      .map((entry) => `${entry.value}px dans « ${entry.declaration} »`)
    expect(offenders).toEqual([])
  })

  /**
   * Les jetons eux-mêmes : sans ce contrôle, `--space-4` pourrait valoir 13px et l'échelle
   * existerait dans le contrat sans exister dans le rendu.
   */
  test("les jetons d'espacement valent l'échelle qu'ils nomment", () => {
    const token = /--space-(\d+)\s*:\s*(\d+(?:\.\d+)?)px;/g
    const found = [...CSS.matchAll(token)].map((match) => ({ step: Number(match[1]), value: Number(match[2]) }))
    expect(found.length).toBe(SPACE.length)
    expect(found.map((entry) => entry.value).sort((a, b) => a - b)).toEqual(SPACE)
    expect(found.map((entry) => entry.step).sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8])
  })

  test("les jetons de rayon valent l'échelle qu'ils nomment", () => {
    const token = /--radius-(chip|control|panel|pill)\s*:\s*(\d+(?:\.\d+)?)px;/g
    const found = Object.fromEntries([...CSS.matchAll(token)].map((match) => [match[1], Number(match[2])]))
    expect(found).toEqual({ chip: 4, control: 8, panel: 12, pill: 999 })
  })
})
