import { describe, expect, test } from "vitest"
import { PERMISSION_TOOLS } from "../transport/permission-config"
import {
  accessGroups,
  accessRows,
  actionLabel,
  globalAction,
  globalNote,
  isCurrent,
  patternNote,
  ruleSummary,
  toolLabel,
} from "./access-model"

/**
 * Le modèle de la feuille d'accès, testé sur les trois cas qui se ressemblent à l'écran et ne se
 * règlent pas pareil : une action, une table de motifs, rien du tout (donc le joker `*`).
 *
 * Le cas `*` est celui qui a motivé ces tests : une règle globale qui disparaîtrait à la première
 * écriture ferait autoriser ce qu'on croyait refusé — le contraire d'`AC-14`.
 */

describe("accessRows", () => {
  test("une ligne par clé du schéma, avec un libellé en clair", () => {
    const rows = accessRows({})
    expect(rows.map((row) => row.tool)).toEqual([...PERMISSION_TOOLS])
    for (const row of rows) {
      expect(row.label.length).toBeGreaterThan(0)
      // Un nom de clé n'est pas une phrase : `grep`, `doom_loop` ne s'affichent jamais tels quels.
      expect(row.label).not.toBe(row.tool)
      expect(row.label).not.toMatch(/_/)
    }
    expect(toolLabel("bash")).toBe("Run commands")
  })

  test("une action directe est la valeur courante", () => {
    const [bash] = accessRows({ bash: "deny" }).filter((row) => row.tool === "bash")
    expect(bash.action).toBe("deny")
    expect(bash.isPatternTable).toBe(false)
    expect(ruleSummary(bash)).toBe("Deny")
    expect(isCurrent(bash, "deny")).toBe(true)
    expect(isCurrent(bash, "allow")).toBe(false)
  })

  test("une table de motifs n'a pas d'action et annonce qu'un choix la remplace", () => {
    const [bash] = accessRows({ bash: { "git *": "allow", "rm *": "deny" } }).filter((row) => row.tool === "bash")
    expect(bash.action).toBeUndefined()
    expect(bash.isPatternTable).toBe(true)
    expect(bash.patterns).toBe(2)
    expect(ruleSummary(bash)).toBe("2 patterns")
    expect(patternNote(bash)).toMatch(/replaces/)
    // Les autres outils n'ont rien à remplacer : pas de note.
    const [read] = accessRows({ bash: { "git *": "allow" } }).filter((row) => row.tool === "read")
    expect(patternNote(read)).toBeUndefined()
  })

  test("le joker `*` est une règle héritée, pas un défaut implicite", () => {
    const rules = { "*": "deny", read: "allow" } as const
    expect(globalAction(rules)).toBe("deny")
    expect(globalNote(rules)).toContain("deny")
    const rows = accessRows(rules)
    const read = rows.find((row) => row.tool === "read")
    const bash = rows.find((row) => row.tool === "bash")
    // L'outil qui a sa règle n'hérite pas : c'est le sens de la précédence.
    expect(read?.inherited).toBeUndefined()
    expect(ruleSummary(read!)).toBe("Allow")
    expect(bash?.inherited).toBe("deny")
    expect(ruleSummary(bash!)).toBe("Inherits deny")
  })

  test("sans règle ni joker, la ligne dit « Not set »", () => {
    const [read] = accessRows({}).filter((row) => row.tool === "read")
    expect(read.inherited).toBeUndefined()
    expect(ruleSummary(read)).toBe("Not set")
    expect(globalNote({})).toBeUndefined()
  })
})

describe("une table dont le `*` porte une action", () => {
  test("`{ \"*\": \"ask\" }` donne la valeur effective de l'outil", () => {
    const [bash] = accessRows({ bash: { "*": "ask" } }).filter((row) => row.tool === "bash")
    expect(bash.action).toBe("ask")
    expect(bash.patterns).toBe(0)
    expect(bash.isPatternTable).toBe(false)
    expect(ruleSummary(bash)).toBe("Ask")
    expect(isCurrent(bash, "ask")).toBe(true)
    expect(patternNote(bash)).toBeUndefined()
  })

  test("un scalaire et son `{ \"*\": action }` se lisent pareil", () => {
    const [scalar] = accessRows({ bash: "allow" }).filter((row) => row.tool === "bash")
    const [table] = accessRows({ bash: { "*": "allow" } }).filter((row) => row.tool === "bash")
    expect(scalar.action).toBe("allow")
    expect(table.action).toBe("allow")
    expect(ruleSummary(scalar)).toBe("Allow")
    expect(ruleSummary(table)).toBe("Allow")
  })

  test("un joker et des motifs nommés s'affichent tous les deux", () => {
    const [read] = accessRows({ read: { "*": "allow", "*.env": "ask" } }).filter((row) => row.tool === "read")
    expect(read.action).toBe("allow")
    expect(read.patterns).toBe(1)
    expect(read.isPatternTable).toBe(true)
    expect(ruleSummary(read)).toBe("Allow · 1 pattern")
    expect(patternNote(read)).toMatch(/replaces/)
  })

  test("une table sans `*` n'invente pas d'action globale", () => {
    const [bash] = accessRows({ bash: { "git *": "deny" } }).filter((row) => row.tool === "bash")
    const [read] = accessRows({ read: { "*.env": "ask" } }).filter((row) => row.tool === "read")
    for (const row of [bash, read]) {
      expect(row.action).toBeUndefined()
      expect(row.patterns).toBe(1)
      expect(row.isPatternTable).toBe(true)
      expect(ruleSummary(row)).toBe("1 pattern")
      expect(isCurrent(row, "deny")).toBe(false)
      expect(isCurrent(row, "ask")).toBe(false)
    }
  })
})

describe("accessGroups", () => {
  test("sépare les outils à motifs des outils à action seule, sans perdre de ligne", () => {
    const groups = accessGroups({ bash: "allow" })
    expect(groups.map((group) => group.key)).toEqual(["patterns", "single"])
    const total = groups.reduce((count, group) => count + group.rows.length, 0)
    expect(total).toBe(PERMISSION_TOOLS.length)

    const single = groups.find((group) => group.key === "single")!
    expect(single.rows.map((row) => row.tool)).toContain("todowrite")
    expect(single.rows.every((row) => row.actionOnly)).toBe(true)

    const patterns = groups.find((group) => group.key === "patterns")!
    expect(patterns.rows.map((row) => row.tool)).toContain("bash")
    expect(patterns.rows.some((row) => row.actionOnly)).toBe(false)
  })

  test("les libellés d'action sont l'anglais du schéma", () => {
    expect(actionLabel("ask")).toBe("Ask")
    expect(actionLabel("allow")).toBe("Allow")
    expect(actionLabel("deny")).toBe("Deny")
  })
})
