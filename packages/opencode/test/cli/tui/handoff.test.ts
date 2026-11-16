import { describe, expect, test } from "bun:test"
import { buildHandoff } from "@/cli/cmd/tui/util/handoff"

describe("buildHandoff", () => {
  test("produces a self-contained document with every available section", () => {
    const text = buildHandoff({
      sourceID: "ses_abc",
      sourceTitle: "Remove the hardcoded free plan",
      directory: "C:\\jeanluc\\boutikV2",
      goal: "drop the free plan from the subscription page",
      lastUser: "continue",
      lastAssistant: "Page updated, tests remain.",
      tools: [{ tool: "bash", status: "completed", output: "ok" }],
      files: [{ file: "src/pages/subscription.tsx", additions: 12, deletions: 3 }],
      todos: [{ content: "update the tests", status: "pending" }],
    })
    expect(text).toContain("# Session handoff")
    expect(text).toContain("ses_abc")
    expect(text).toContain("## Goal")
    expect(text).toContain("drop the free plan")
    expect(text).toContain("## Last working state")
    expect(text).toContain("src/pages/subscription.tsx (+12/-3)")
    expect(text).toContain("- bash (completed) — ok")
    expect(text).toContain("- [ ] update the tests")
    expect(text).toContain("## How to continue")
  })

  test("a tool that never returned is reported as interrupted, never as a success", () => {
    const text = buildHandoff({
      sourceID: "ses_abc",
      tools: [{ tool: "browse_screenshot", status: "running" }],
    })
    expect(text).toContain("browse_screenshot (interrupted (never returned))")
  })

  test("a 17 838-character last state (the longest measured) is kept whole", () => {
    // Real measurement: the longest final assistant text on the two audited sessions.
    const body = `${"ligne de contexte\n".repeat(900)}### In Progress\n- Mesure du builder e5706\n`
    expect(body.length).toBeGreaterThan(15_000)
    const text = buildHandoff({ sourceID: "ses_abc", lastAssistant: body })
    expect(text).toContain("### In Progress")
    expect(text).toContain("Mesure du builder e5706")
    expect(text).not.toContain("characters omitted")
  })

  test("when the last state exceeds the budget, its end survives and the omission is stated", () => {
    const body = `DEBUT\n${"x".repeat(60_000)}\nFIN-DU-STEP\n`
    const text = buildHandoff({ sourceID: "ses_abc", lastAssistant: body })
    expect(text).toContain("FIN-DU-STEP")
    expect(text).not.toContain("DEBUT")
    expect(text).toContain("characters omitted")
  })

  test("the most recent tools win when a step has more calls than the budget", () => {
    const tools = Array.from({ length: 30 }, (_, i) => ({ tool: `tool-${i}`, status: "completed" }))
    const text = buildHandoff({ sourceID: "ses_abc", tools })
    expect(text).toContain("tool-29")
    expect(text).not.toContain("- tool-0 ")
  })

  test("a tight limit squeezes the elastic sections but keeps the contract", () => {
    const text = buildHandoff({
      sourceID: "ses_abc",
      goal: "g".repeat(5_000),
      lastAssistant: "a".repeat(50_000),
      lastUser: "y".repeat(50_000),
      limit: 2_000,
    })
    expect(text.length).toBeLessThanOrEqual(2_080)
    expect(text).toContain("# Session handoff")
    expect(text).toContain("## How to continue")
  })

  test("an impossible limit falls back to an explicit truncation marker", () => {
    const text = buildHandoff({ sourceID: "ses_abc", lastAssistant: "a".repeat(50_000), limit: 120 })
    expect(text).toContain("handoff truncated to 120 characters")
  })

  test("a minimal input does not break", () => {
    const text = buildHandoff({ sourceID: "ses_min" })
    expect(text).toContain("# Session handoff")
    expect(text).toContain("ses_min")
    expect(text).toContain("## How to continue")
  })

  test("no French UI text leaks into the produced document", () => {
    const text = buildHandoff({
      sourceID: "ses_abc",
      sourceTitle: "t",
      tools: [{ tool: "bash", status: "running" }],
      todos: [{ content: "x", status: "pending" }],
    })
    for (const french of ["Reprise", "Session d'origine", "Objectif", "Dernier", "Fichiers", "Outils", "Todos ouvertes", "Consigne", "interrompu", "tronqué", "Titre :", "Projet :"]) {
      expect(text).not.toContain(french)
    }
  })
})
