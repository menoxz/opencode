import { describe, expect, test } from "vitest"
import type { AgentNode } from "./agents"
import { contextTokens, contextVolume, dominantSources, edgePairs, keepRows, rowState, rowStateLabel, subagentRow, subagentRows } from "./subagents"
import { currentSession, pathTo, popSession, pushSession, recallScroll, rememberScroll } from "../screens/thread/navigation"
import type { StreamMessage } from "./stream"

/**
 * `D-0027` — la projection de la liste et de la navigation, **sans DOM**.
 *
 * Ce que ces tests tiennent : un descendant seul devient une ligne (pas un frère, pas une session sans
 * `parentID` dans la chaîne), l'indentation est la profondeur, et le chemin d'un petit-enfant passe
 * par son parent. Le rendu est prouvé séparément (`subagents.test.tsx`) ; ici c'est la donnée qui est
 * réfutable.
 */

const node = (id: string, children: AgentNode[] = []): AgentNode => ({
  id,
  agent: `agent-${id}`,
  title: `task ${id}`,
  created: 0,
  children,
})

describe("D-0027 — projection arbre → lignes", () => {
  const tree = [node("a", [node("a1"), node("a2", [node("a21")])]), node("b")]

  test("seuls les descendants deviennent des lignes, parents avant enfants", () => {
    expect(subagentRows(tree).map((row) => row.id)).toEqual(["a", "a1", "a2", "a21", "b"])
    // La racine n'est pas un nœud de l'arbre : `agentTree` l'a déjà exclue par construction.
    expect(subagentRows([])).toEqual([])
  })

  test("l'indentation est la profondeur, et le parent est nommé", () => {
    const rows = subagentRows(tree)
    expect(rows.map((row) => row.depth)).toEqual([0, 1, 1, 2, 0])
    expect(rows.find((row) => row.id === "a21")?.parentId).toBe("a2")
    expect(subagentRow(rows, "a2")?.title).toBe("task a2")
    // Une session absente de l'arbre ne produit aucune ligne : pas de frère, pas d'orphelin.
    expect(subagentRow(rows, "other")).toBeUndefined()
  })
})

describe("D-0027 — navigation par session", () => {
  test("ouvrir un petit-enfant construit le chemin par son parent, jamais un saut à la racine", () => {
    const rows = subagentRows([node("a", [node("a1"), node("a2", [node("a21")])])])
    expect(pathTo("root", rows, "a21")).toEqual(["a", "a2", "a21"])
    expect(currentSession("root", pathTo("root", rows, "a2"))).toBe("a2")
    // Une cible hors arbre ne fabrique pas une parenté.
    expect(pathTo("root", rows, "other")).toEqual([])
    expect(currentSession("root", [])).toBe("root")
  })

  test("la pile revient d'un cran et ne remonte pas au-dessus de la racine", () => {
    let path = pushSession([], "a")
    path = pushSession(path, "a1")
    expect(currentSession("root", path)).toBe("a1")
    expect(currentSession("root", popSession(path))).toBe("a")
    expect(popSession([])).toEqual([])
    // Rouvrir la session déjà affichée ne fait pas grandir la pile.
    expect(pushSession(["a"], "a")).toEqual(["a"])
  })

  test("le défilement se retient par session et ignore une valeur non finie", () => {
    const memory = new Map<string, number>()
    expect(rememberScroll(memory, "a", 512)).toBe(true)
    expect(rememberScroll(memory, "a", Number.NaN)).toBe(false)
    expect(recallScroll(memory, "a")).toBe(512)
    expect(recallScroll(memory, "b")).toBeUndefined()
  })
})

describe("D-0027 — statut d'une ligne", () => {
  test("blocked prime sur busy, et le repos ne s'annonce pas", () => {
    expect(rowState("busy", true)).toBe("blocked")
    expect(rowState("busy", false)).toBe("busy")
    expect(rowState("idle", false)).toBe("idle")
    expect(rowStateLabel("blocked")).toBe("blocked")
    expect(rowStateLabel("busy")).toBe("working")
    expect(rowStateLabel("retry")).toBe("retrying")
    expect(rowStateLabel("idle")).toBe("")
  })
})

/** Un message assistant avec des jetons et des parts, comme le transport les projette. */
const assistant = (id: string, input: Partial<StreamMessage> = {}): StreamMessage => ({
  id,
  role: "assistant",
  parts: [],
  ...input,
})

describe("D-0027 — données de la carte C, seulement si dérivables", () => {
  /**
   * `F-01` : le volume de contexte est `input + cache.read + cache.write` du **dernier tour**, jamais
   * `output + reasoning`. Une production sans mesure d'entrée ne s'affiche pas comme un contexte.
   */
  test("le contexte lit input + cache, jamais la production", () => {
    expect(contextTokens([])).toBeUndefined()
    expect(contextTokens([assistant("m1", { tokens: { output: 1200, reasoning: 300 } })])).toBeUndefined()
    expect(
      contextTokens([
        assistant("m1", { tokens: { output: 100, reasoning: 10, input: 800, cacheRead: 200, cacheWrite: 50 } }),
        assistant("m2", { tokens: { output: 100, reasoning: 10, input: 900, cacheRead: 0, cacheWrite: 0 } }),
      ]),
    ).toBe(900)
    // Un `input` à zéro avec des mesures de cache reste une mesure positive.
    expect(contextTokens([assistant("m3", { tokens: { output: 0, reasoning: 0, input: 0, cacheRead: 300 } })])).toBe(300)
    // Un contexte mesuré à zéro n'est pas une donnée : on n'affiche pas « 0 context ».
    expect(contextTokens([assistant("m4", { tokens: { output: 5, reasoning: 0, input: 0 } })])).toBeUndefined()
  })

  test("le volume lisible n'invente pas de zéro et change d'unité", () => {
    expect(contextVolume(undefined)).toBe("")
    expect(contextVolume(0)).toBe("")
    expect(contextVolume(847)).toBe("847")
    expect(contextVolume(1_200)).toBe("1.2k")
    expect(contextVolume(1_000)).toBe("1k")
    expect(contextVolume(3_400_000)).toBe("3.4M")
  })

  test("les sources dominantes ne retiennent que des lectures réelles, classées et bornées", () => {
    const step = (id: string, tool: string, title: string) => ({
      kind: "step" as const,
      id,
      callID: id,
      tool,
      state: "executed" as const,
      title,
    })
    const messages = [
      assistant("m1", { parts: [step("s1", "read", "a.ts"), step("s2", "read", "a.ts"), step("s3", "grep", "b.ts")] }),
      assistant("m2", { parts: [step("s4", "bash", "npm test"), step("s5", "glob", "b.ts")] }),
    ]
    // `bash` n'est pas une source : son titre est une commande, pas un fichier.
    expect(dominantSources(messages)).toEqual([
      { name: "a.ts", count: 2 },
      { name: "b.ts", count: 2 },
    ])
    expect(dominantSources(messages, 1)).toEqual([{ name: "a.ts", count: 2 }])
    expect(dominantSources([])).toEqual([])
  })

  test("les rangées inchangées gardent leur identité ; une arête par couple parent→enfant", () => {
    const rows = subagentRows([node("a", [node("a1")]), node("b")])
    expect(keepRows([], rows)).toEqual(rows)

    const same = keepRows(rows, rows.map((row) => ({ ...row })))
    // Même contenu : les objets d'origine sont rendus, donc `<For>` ne remplace pas le DOM.
    expect(same.map((row, index) => row === rows[index])).toEqual([true, true, true])

    const changed = keepRows(rows, rows.map((row) => (row.id === "a1" ? { ...row, title: "new" } : { ...row })))
    expect(changed[0]).toBe(rows[0])
    expect(changed[1]).not.toBe(rows[1])
    expect(changed[1].title).toBe("new")

    // `from` est le parent réel, y compris la racine qui n'est pas une ligne.
    expect(edgePairs(subagentRows([node("a", [node("a1")])]))).toEqual([
      { from: "a", to: "a1" },
    ])
    expect(edgePairs(rows)).toEqual([{ from: "a", to: "a1" }])
  })
})
