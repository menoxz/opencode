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

  test("stays bounded: the text never exceeds the requested limit", () => {
    const text = buildHandoff({
      sourceID: "ses_abc",
      lastAssistant: "x".repeat(50_000),
      lastUser: "y".repeat(50_000),
      limit: 2_000,
    })
    expect(text.length).toBeLessThanOrEqual(2_000 + 80)
    expect(text).toContain("handoff truncated")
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
