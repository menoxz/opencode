import { describe, expect, test } from "vitest"
import {
  EMPTY_TEXT,
  attention,
  groupRows,
  groupSummary,
  labelOf,
  messageLabel,
  messageRows,
  verbOf,
  type Group,
  type Message,
} from "./groups"

const message = (overrides: Partial<Message> = {}): Message => ({
  id: "msg_1",
  source: "ses_a",
  sourceAgent: "architect",
  receiver: "ses_b",
  performative: "request",
  hops: 5,
  seq: 1,
  state: "delivered",
  text: "do the thing",
  created: 1_000,
  ...overrides,
})

const group = (overrides: Partial<Group> = {}): Group => ({
  id: "grp_1",
  owner: "ses_parent",
  name: "projet",
  members: [
    { id: "ses_a", agent: "architect" },
    { id: "ses_b", agent: "designer" },
    { id: "ses_c", agent: "executor" },
  ],
  created: 0,
  ...overrides,
})

describe("agent message vocabulary", () => {
  test("maps every act to a human verb and label", () => {
    expect(verbOf("request")).toBe("asked")
    expect(verbOf("inform")).toBe("reported")
    expect(verbOf("not-understood")).toBe("failed")
    expect(labelOf("query")).toBe("question")
    expect(labelOf("propose")).toBe("proposal")
    expect(labelOf("inform")).toBe("update")
  })

  test("only an unanswered question asks for attention", () => {
    expect(attention(message({ performative: "query", state: "delivered" }))).toBe(true)
    expect(attention(message({ performative: "query", state: "answered" }))).toBe(false)
    expect(attention(message({ performative: "query", state: "expired" }))).toBe(false)
    expect(attention(message({ performative: "inform" }))).toBe(false)
    expect(attention(message({ performative: "request" }))).toBe(false)
  })
})

describe("message rows", () => {
  test("keeps the sequence order and exposes the agent name", () => {
    const rows = messageRows([
      message({ id: "b", seq: 2, performative: "agree", text: "ok" }),
      message({ id: "a", seq: 1, text: "first" }),
    ])
    expect(rows.map((row) => row.performative)).toEqual(["request", "agree"])
    expect(rows[0].agent).toBe("architect")
    expect(rows[0].verb).toBe("asked")
  })

  test("collapses a burst of updates from one agent into a single row", () => {
    const rows = messageRows([
      message({ id: "a", seq: 1, performative: "inform", created: 1_000 }),
      message({ id: "b", seq: 2, performative: "inform", created: 1_010 }),
      message({ id: "c", seq: 3, performative: "inform", created: 1_020 }),
    ])
    expect(rows).toHaveLength(1)
    expect(rows[0].count).toBe(3)
    expect(messageLabel(rows[0])).toBe("3 updates")
  })

  test("never collapses across agents or across the window", () => {
    const other = messageRows([
      message({ id: "a", seq: 1, performative: "inform", sourceAgent: "designer" }),
      message({ id: "b", seq: 2, performative: "inform", sourceAgent: "executor" }),
    ])
    expect(other).toHaveLength(2)

    const far = messageRows([
      message({ id: "a", seq: 1, performative: "inform", created: 1_000 }),
      message({ id: "b", seq: 2, performative: "inform", created: 200_000 }),
    ])
    expect(far).toHaveLength(2)
  })

  test("does not collapse requests into a count", () => {
    const rows = messageRows([
      message({ id: "a", seq: 1 }),
      message({ id: "b", seq: 2 }),
    ])
    expect(rows).toHaveLength(2)
    expect(rows[0].count).toBe(1)
  })

  test("an empty body reads as a word, never as a blank line", () => {
    expect(messageRows([message({ text: "   " })])[0].text).toBe(EMPTY_TEXT)
  })

  test("falls back to a neutral agent name instead of showing a session id", () => {
    expect(messageRows([message({ sourceAgent: undefined })])[0].agent).toBe("agent")
  })
})

describe("group rows", () => {
  test("counts members and unanswered questions, newest activity first", () => {
    const rows = groupRows(
      [group(), group({ id: "grp_2", name: undefined, members: [], created: 1 })],
      [
        message({ id: "q", group: "grp_1", performative: "query", state: "delivered", created: 5_000 }),
        message({ id: "i", group: "grp_1", performative: "inform", created: 9_000 }),
        message({ id: "o", group: "grp_2", performative: "request", created: 7_000 }),
      ],
    )
    expect(rows[0].id).toBe("grp_1")
    expect(rows[0].agents).toBe(3)
    expect(rows[0].attention).toBe(1)
    expect(rows[0].last).toBe(9_000)
    expect(rows[1].name).toBe("Untitled group")
  })

  test("summarises without a technical identifier", () => {
    expect(groupSummary({ id: "grp_1", name: "x", agents: 3, attention: 1 })).toBe("3 agents · 1 needs answer")
    expect(groupSummary({ id: "grp_1", name: "x", agents: 1, attention: 0 })).toBe("1 agent")
  })
})
