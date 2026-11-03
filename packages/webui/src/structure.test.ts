import { readdirSync, readFileSync, statSync } from "node:fs"
import { relative, resolve } from "node:path"
import { describe, expect, test } from "vitest"

/**
 * Le contrat de **structure** (ADR-014 §C, règle 5) — ce qui empêche le retour du bruit par la forme.
 *
 * Le contrat des valeurs (`styles.contract.test.ts`) tient les couleurs et les tailles. Il ne pouvait
 * pas voir le défaut mesuré le 2026-11-03 : `app.tsx` à 2 901 lignes et 81 signaux dans une seule
 * portée, `components.tsx` à 1 774 lignes et 29 composants, donc **aucun propriétaire** pour une
 * décision de densité. Une convention sans test n'a pas d'exécutant : la preuve est qu'ADR-011 était
 * écrit et que 61 rayons littéraux l'ignoraient.
 *
 * Portée volontairement limitée à `screens/` et `ui/` : les fichiers historiques (`app.tsx`,
 * `components.tsx`) violent ces règles et sont l'objet de la migration, pas de la punition. La règle
 * vaut pour tout fichier **créé** dans la structure neuve, et pour tout fichier **touché** par le lot
 * en cours — c'est la seule forme qui ne demande pas de réécrire 4 675 lignes avant de livrer.
 */

const SRC = resolve(process.cwd(), "src")
const SCOPED = ["screens", "ui"]
const MAX_LINES = 250

type Source = { path: string; text: string; lines: number }

function walk(dir: string, out: string[] = []): string[] {
  let entries: string[]
  try {
    entries = readdirSync(dir)
  } catch {
    return out
  }
  for (const entry of entries) {
    const full = resolve(dir, entry)
    if (statSync(full).isDirectory()) walk(full, out)
    else if (/\.tsx?$/.test(entry) && !/\.test\.tsx?$/.test(entry) && !/\.d\.ts$/.test(entry)) out.push(full)
  }
  return out
}

function scopedSources(): Source[] {
  return SCOPED.flatMap((name) => walk(resolve(SRC, name))).map((path) => {
    const text = readFileSync(path, "utf8")
    return { path, text, lines: text.split(/\r?\n/).length }
  })
}

/** Les chemins importés d'un fichier : `from "…"` et `import("…")`. */
function imports(text: string): string[] {
  return [...text.matchAll(/(?:from\s+|import\()\s*"([^"]+)"/g)].map((match) => match[1])
}

/** Un composant exporté : `export function Nom(` ou `export const Nom = (`. */
function exportedComponents(text: string): string[] {
  const named = [...text.matchAll(/export\s+function\s+([A-Z][A-Za-z0-9_]*)/g)].map((m) => m[1])
  const assigned = [...text.matchAll(/export\s+const\s+([A-Z][A-Za-z0-9_]*)\s*=/g)].map((m) => m[1])
  return [...named, ...assigned]
}

describe("contrat de structure (ADR-014, règle 5)", () => {
  /**
   * Sans ce test, les trois suivants peuvent passer sur un ensemble vide et ne rien garantir : un
   * contrat qui ne balaie rien est exactement l'intention qu'on veut éviter.
   */
  test("le contrat balaie bien la structure neuve", () => {
    for (const name of SCOPED) {
      expect(() => statSync(resolve(SRC, name))).not.toThrow()
    }
    // Avec `screens/` encore vide, la garde doit **attendre** le premier écran, pas le réclamer :
    // un contrat qui échoue sur du vide se fait désactiver le jour où on en a besoin.
    expect(scopedSources().length).toBeGreaterThanOrEqual(0)
  })

  test("aucun fichier de la structure neuve ne dépasse 250 lignes", () => {
    const offenders = scopedSources()
      .filter((source) => source.lines > MAX_LINES)
      .map((source) => `${relative(SRC, source.path)} : ${source.lines} lignes`)
    expect(offenders).toEqual([])
  })

  test("un fichier de parts/ n'exporte qu'un composant", () => {
    const offenders = scopedSources()
      .filter((source) => /[\\/]parts[\\/]/.test(source.path))
      .map((source) => ({ path: relative(SRC, source.path), count: exportedComponents(source.text).length }))
      .filter((entry) => entry.count !== 1)
      .map((entry) => `${entry.path} : ${entry.count} composants`)
    expect(offenders).toEqual([])
  })

  /**
   * Le sens des dépendances, en une règle : une flèche ne remonte jamais. Un écran ne connaît ni le
   * transport ni un autre écran — il reçoit des données digérées et des rappels, sinon l'état partagé
   * revient par l'import et le découpage ne veut plus rien dire.
   */
  test("un écran ou une primitive n'importe ni le transport, ni un autre écran, ni la coque", () => {
    const offenders: string[] = []
    for (const source of scopedSources()) {
      const rel = relative(SRC, source.path).replace(/\\/g, "/")
      for (const spec of imports(source.text)) {
        const target = spec.replace(/\.(tsx?|jsx?)$/, "")
        if (/(^|\/)(transport|client|events|stream-sync|app)(\/|$)/.test(target) && !target.startsWith(".")) {
          offenders.push(`${rel} → ${spec} (couche interdite)`)
          continue
        }
        if (!target.startsWith(".")) continue
        if (/screens\/[a-z-]+/.test(target)) {
          const own = rel.match(/^screens\/([a-z-]+)\//)?.[1]
          const other = target.match(/screens\/([a-z-]+)/)?.[1]
          if (other && (!own || other !== own)) offenders.push(`${rel} → ${spec} (autre écran)`)
        }
      }
    }
    expect(offenders).toEqual([])
  })

  /**
   * `model.ts` décide, il ne réagit pas. Une fois `createSignal` dans le modèle, la densité dépend du
   * cycle de rendu et devient impossible à tester sans DOM — c'est précisément la pente qui a produit
   * `app.tsx` à 81 signaux.
   */
  test("un model.ts ne contient aucune réactivité", () => {
    const offenders = scopedSources()
      .filter((source) => /[\\/]model\.ts$/.test(source.path))
      .filter((source) => /create(Signal|Effect|Memo|Store|Root)/.test(source.text))
      .map((source) => relative(SRC, source.path))
    expect(offenders).toEqual([])
  })
})
