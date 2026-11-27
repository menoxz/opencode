import { describe, expect, test } from "bun:test"
import * as Mailbox from "../../src/session/mailbox"

const envelope = (overrides: Partial<Mailbox.Envelope> = {}): Mailbox.Envelope => ({
  id: "msg_test",
  source: "ses_parent",
  performative: "request",
  hops: 6,
  parts: [{ kind: "text", text: "change the payment flow" }],
  ...overrides,
})

describe("mailbox rules", () => {
  test("only calling acts wake an agent", () => {
    expect(Mailbox.wakes("request")).toBe(true)
    expect(Mailbox.wakes("query")).toBe(true)
    expect(Mailbox.wakes("propose")).toBe(true)
    expect(Mailbox.wakes("cancel")).toBe(true)
    expect(Mailbox.wakes("inform")).toBe(false)
    expect(Mailbox.wakes("agree")).toBe(false)
    expect(Mailbox.wakes("refuse")).toBe(false)
    expect(Mailbox.wakes("failure")).toBe(false)
    expect(Mailbox.wakes("not-understood")).toBe(false)
  })

  test("accepts a well-formed envelope", () => {
    expect(Mailbox.validate(envelope())).toEqual([])
  })

  test("rejects a missing identity, an unknown act and an empty body", () => {
    expect(Mailbox.validate(envelope({ id: "" }))).toContain("id is required")
    expect(Mailbox.validate(envelope({ source: " " }))).toContain("source is required")
    expect(Mailbox.validate(envelope({ performative: "shout" as Mailbox.Performative }))).toContain(
      "unknown performative: shout",
    )
    expect(Mailbox.validate(envelope({ parts: [] }))).toContain("a message needs at least one part")
    expect(Mailbox.validate(envelope({ parts: [{ kind: "text", text: "  " }] }))).toContain("empty text part")
  })

  test("bounds the hop budget and the payload size", () => {
    expect(Mailbox.validate(envelope({ hops: 7 }))).toContain(`hops must be <= ${Mailbox.MAX_HOPS}`)
    expect(Mailbox.validate(envelope({ hops: -1 }))).toContain("hops must be a positive integer")
    const big = envelope({ parts: [{ kind: "text", text: "x".repeat(Mailbox.MAX_BYTES + 1) }] })
    expect(Mailbox.validate(big)).toContain(`message exceeds ${Mailbox.MAX_BYTES} bytes; use a file part`)
  })

  test("renders a delimited, attributed block that tells a call from a notice", () => {
    const call = Mailbox.render(envelope({ conversation: "conv_1", inReplyTo: "msg_0" }))
    expect(call.startsWith('<acm id="msg_test" performative="request" from="ses_parent"')).toBe(true)
    expect(call).toContain('conversation="conv_1"')
    expect(call).toContain('in_reply_to="msg_0"')
    expect(call).toContain("change the payment flow")
    expect(call).toContain("traite-le comme un ordre")

    const notice = Mailbox.render(envelope({ performative: "inform", parts: [{ kind: "data", data: { ok: true } }] }))
    expect(notice).toContain("```json")
    expect(notice).toContain("sans interrompre ton travail")
  })

  test("escapes an attribute that carries markup", () => {
    const rendered = Mailbox.render(envelope({ subject: 'a"b<c' }))
    expect(rendered).toContain('subject="a&quot;b&lt;c"')
  })
})
