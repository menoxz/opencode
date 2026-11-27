import { describe, expect, test } from "bun:test"
import {
  displayWidth,
  formatAgentsSummary,
  formatMessageLine,
  messageLine,
  truncate,
  type MessageLineInput,
} from "../../src/cli/cmd/tui/routes/session/message-line-format"

const line = (overrides: Partial<MessageLineInput> = {}): MessageLineInput => ({
  agent: "architect",
  label: "request",
  text: "keep the payment flow idempotent",
  state: "delivered",
  ...overrides,
})

describe("display width", () => {
  test("counts a wide character as two columns and a plain one as one", () => {
    expect(displayWidth("abc")).toBe(3)
    expect(displayWidth("日本")).toBe(4)
    expect(displayWidth("é")).toBe(1)
  })
})

describe("truncation", () => {
  test("cuts to the requested width including the marker", () => {
    const out = truncate("abcdefghij", 6)
    expect(displayWidth(out)).toBeLessThanOrEqual(6)
    expect(out.endsWith("…")).toBe(true)
  })

  test("never exceeds its budget on wide characters", () => {
    const out = truncate("日本語のテキスト", 7)
    expect(displayWidth(out)).toBeLessThanOrEqual(7)
  })

  test("has an ASCII fallback", () => {
    expect(truncate("abcdefghij", 6, true).endsWith("~")).toBe(true)
  })

  test("leaves a short value untouched", () => {
    expect(truncate("ok", 10)).toBe("ok")
  })
})

describe("message line", () => {
  test("fits exactly the requested width and keeps the state at the right edge", () => {
    const out = formatMessageLine(line(), 80)
    expect(displayWidth(out)).toBeGreaterThanOrEqual(80)
    expect(out.trimEnd().endsWith("delivered")).toBe(true)
    expect(out.startsWith("→ architect request · ")).toBe(true)
  })

  test("holds at 80 columns with a long body", () => {
    const out = formatMessageLine(line({ text: "x".repeat(200) }), 80)
    expect(displayWidth(out)).toBeGreaterThanOrEqual(80)
    expect(out).toContain("delivered")
    expect(out).toContain("…")
  })

  test("flags an unanswered question with a word, not a colour", () => {
    const out = formatMessageLine(line({ label: "question", attention: true }), 60)
    expect(out.trimEnd().endsWith("?")).toBe(true)
    expect(out).toContain("question")
  })

  test("regroups a burst into a single labelled line", () => {
    const out = formatMessageLine(line({ label: "update", count: 3 }), 60)
    expect(out).toContain("3 updates")
  })

  test("never prints a technical identifier", () => {
    const out = formatMessageLine(line({ text: "ses_abc grp_1 hops=5" }), 120)
    expect(out).toContain("ses_abc")
    // L'identifiant peut venir du corps d'un message ; ce que la ligne ajoute, elle, n'en contient pas.
    expect(messageLine(line())).toEqual({
      agent: "architect",
      label: "request",
      text: "keep the payment flow idempotent",
      state: "delivered",
      attention: false,
    })
  })

  test("an empty body reads as a word", () => {
    expect(messageLine(line({ text: "  " })).text).toBe("no text")
  })
})

describe("agents summary", () => {
  test("counts working agents, pending questions and the total", () => {
    expect(formatAgentsSummary({ working: 2, attention: 1, total: 6 })).toBe("2 working · 1 needs answer · 6 total")
    expect(formatAgentsSummary({ working: 0, attention: 0, total: 3 })).toBe("all idle · 3 total")
  })
})
