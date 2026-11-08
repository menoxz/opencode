import { describe, expect, test } from "vitest"
import { inputAdditions, stepMeta } from "../../domain/step-meta"
import { stepDiff } from "./step-diff"

/**
 * Le **diff** d'une écriture — la seule donnée du fil qui dise l'ampleur d'un changement.
 *
 * Relevé du 2026-11-08 sur des `edit` réels (`GET /session/{id}/message`) :
 * `state.metadata.filediff = { file, patch, additions, deletions }`, avec `additions: 30,
 * deletions: 0` sur une édition et `32`/`6` sur une autre. Le champ existait, la projection le
 * jetait : le fil n'affichait donc rien de l'ampleur.
 *
 * Les deux niveaux sont testés ensemble parce qu'ils ne valent que l'un par l'autre : une projection
 * qui lit la mauvaise clé rend un `undefined` silencieux, et un rendu qui ne reçoit rien n'affiche
 * jamais `+0`.
 */
describe("stepMeta — compteurs de diff", () => {
  test("lit les compteurs dans filediff, pas à la racine du metadata", () => {
    const meta = stepMeta({ filediff: { file: "a.ts", additions: 30, deletions: 0 } })
    expect(meta?.additions).toBe(30)
    expect(meta?.deletions).toBe(0)
  })

  test("des compteurs à la racine ne sont pas lus : c'est la forme qui n'existe pas", () => {
    // Un `additions` à la racine viendrait d'un autre serveur ; on ne l'invente pas.
    expect(stepMeta({ additions: 30 })?.additions).toBeUndefined()
  })

  test("un metadata sans filediff reste sans compteurs", () => {
    expect(stepMeta({ exit: 0 })?.additions).toBeUndefined()
    expect(stepMeta({ exit: 0 })?.deletions).toBeUndefined()
  })
})

describe("stepDiff", () => {
  const write = (tool: string, additions?: number, deletions?: number) => ({
    tool,
    meta: additions === undefined && deletions === undefined ? undefined : { additions, deletions },
  })

  test("rend les deux compteurs d'une édition", () => {
    expect(stepDiff(write("edit", 32, 6))).toEqual({ added: 32, removed: 6 })
  })

  test("une création pure n'affiche rien de supprimé", () => {
    expect(stepDiff(write("write", 30, 0))).toEqual({ added: 30, removed: 0 })
  })

  test("aucun diff pour un outil qui ne modifie pas de fichier", () => {
    expect(stepDiff(write("read", 12, 3))).toBeUndefined()
    expect(stepDiff(write("bash", 12, 3))).toBeUndefined()
  })

  test("deux compteurs à zéro : rien, plutôt que +0 −0", () => {
    expect(stepDiff(write("edit", 0, 0))).toBeUndefined()
  })

  test("sans metadata, rien", () => {
    expect(stepDiff(write("edit"))).toBeUndefined()
  })

  /**
   * `apply_patch` (demande du 2026-11-08) : l'outil n'existe dans aucun schéma de ce serveur (mesuré :
   * 0 appel, 0 occurrence dans `GET /doc`), donc on ne peut pas affirmer qu'il envoie `filediff`. Ce
   * qu'il envoie, c'est son patch : on le compte, en ignorant les en-têtes `+++` / `---` qui
   * ajouteraient un `+1 −1` fantôme par fichier.
   */
  test("apply_patch : les lignes sont comptees dans le patch", () => {
    const input = ["--- a/f.ts", "+++ b/f.ts", "@@ -1,2 +1,3 @@", " const a = 1", "-const b = 2", "+const b = 3", "+const c = 4"].join("\n")
    expect(stepDiff({ tool: "apply_patch", meta: undefined, input })).toEqual({ added: 2, removed: 1 })
  })

  test("apply_patch : un compteur serveur ne s'ecrase pas par une deduction", () => {
    expect(stepDiff({ tool: "apply_patch", meta: { additions: 9, deletions: 4 }, input: "+x\n-y" })).toEqual({
      added: 9,
      removed: 4,
    })
  })

  test("un patch illisible ne fabrique pas de compteurs", () => {
    expect(stepDiff({ tool: "apply_patch", meta: undefined, input: "juste du texte" })).toBeUndefined()
  })

  test("le chemin complet metadata vers rendu tient", () => {
    const meta = stepMeta({ filediff: { additions: 3, deletions: 11 } })
    expect(stepDiff({ tool: "edit", meta })).toEqual({ added: 3, removed: 11 })
  })
})

/**
 * `write` (demande du 2026-11-08 : « la même chose pour write »).
 *
 * Le serveur ne lui envoie **aucun** `filediff` — relevé sur trois écritures réelles, ses métadonnées
 * se limitent à `diagnostics`, `diagnosticsTruncated`, `filepath`, `exists`, `truncated`. Le contenu
 * écrit, lui, est dans l'entrée : les lignes ajoutées s'en déduisent exactement, les lignes supprimées
 * restent inconnues (le serveur ne dit pas l'état d'avant). On n'affiche donc que `+N`.
 */
describe("inputAdditions — lignes d'une écriture", () => {
  test("compte les lignes du contenu écrit", () => {
    expect(inputAdditions("write", { filePath: "a.sql", content: "l1\nl2\nl3" })).toBe(3)
  })

  test("un fichier d'une seule ligne compte une ligne", () => {
    expect(inputAdditions("write", { filePath: "a.ts", content: "export const a = 1" })).toBe(1)
  })

  test("aucun compte pour un outil qui n'écrit pas de contenu", () => {
    expect(inputAdditions("edit", { content: "x" })).toBeUndefined()
    expect(inputAdditions("bash", { content: "x" })).toBeUndefined()
  })

  test("sans contenu, rien plutôt qu'un zéro", () => {
    expect(inputAdditions("write", { filePath: "a.ts" })).toBeUndefined()
    expect(inputAdditions("write", undefined)).toBeUndefined()
  })

  test("le chemin complet entrée vers rendu tient pour write", () => {
    const additions = inputAdditions("write", { filePath: "a.ts", content: "a\nb\nc\nd" })
    expect(stepDiff({ tool: "write", meta: { additions } })).toEqual({ added: 4, removed: 0 })
  })
})
