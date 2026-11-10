import { describe, expect, test } from "bun:test"
import { JevCompaction } from "@/jev/compaction"
import type { JevSchema } from "@/jev/schema"
import type { MessageV2 } from "@/session/message-v2"
import { MAX_PRUNABLE_PAIRS, PRUNED_MARKER, derivedNotes, heaviestPairs, pruneEvents, rewriteRefuted } from "@/session/compaction"

const tool = (label: string): MessageV2.ToolPart =>
  ({
    id: `prt_${label}`,
    sessionID: "ses_prune",
    messageID: "msg_prune",
    type: "tool",
    callID: `call_${label}`,
    tool: "bash",
    state: {
      status: "completed",
      input: { command: `run ${label}` },
      output: `result of ${label}`,
      title: label,
      metadata: {},
      time: { start: 0, end: 1 },
    },
  }) as unknown as MessageV2.ToolPart

const assistant = (parts: readonly MessageV2.Part[], id = "msg_a1"): MessageV2.WithParts =>
  ({ info: { id, role: "assistant" }, parts: [...parts] }) as unknown as MessageV2.WithParts

/** A head holding one assistant turn whose tool calls are named `labels`. */
const head = (labels: readonly string[]) => {
  const messages = [assistant(labels.map(tool))]
  return { messages, pairs: JevCompaction.pairTurns(pruneEvents(messages)) }
}

const pair = (callId: string, resultSize: number): JevCompaction.ToolPair => ({
  batch: "b1",
  callId,
  tool: "bash",
  call: "bash",
  result: "r".repeat(resultSize),
})

const noul = (value: number): JevSchema.Answer => ({ type: "noul", noul: value })

describe("derivedNotes", () => {
  const rendered = [
    "<path>C:\\repo\\a.ts</path>",
    "<type>file</type>",
    "<content>",
    "1: alpha",
    "40: beta",
    "",
    "(Showing lines 1-40 of 120.)",
    "</content>",
  ].join("\n")

  const read = (id: string, metadata: Record<string, unknown> = {}): MessageV2.ToolPart =>
    ({
      id: `prt_${id}`,
      sessionID: "ses_prune",
      messageID: "msg_a1",
      type: "tool",
      callID: `call_${id}`,
      tool: "read",
      metadata,
      state: {
        status: "completed",
        input: { filePath: "C:\\repo\\a.ts", offset: 1, limit: 40 },
        output: rendered,
        title: "a.ts",
        metadata: {},
        time: { start: 0, end: 1 },
      },
    }) as unknown as MessageV2.ToolPart

  const text = (value: string): MessageV2.Part => ({ type: "text", text: value }) as unknown as MessageV2.Part
  const thought = (value: string): MessageV2.Part => ({ type: "reasoning", text: value }) as unknown as MessageV2.Part

  test("takes the sentence written right after the read", () => {
    const part = read("r1")
    const messages = [assistant([part, text("Les deux helpers sont dans ce fichier.")])]
    expect(derivedNotes(messages, [part])).toEqual([
      {
        filepath: "C:\\repo\\a.ts",
        mtime: 0,
        size: 0,
        range: { start: 1, end: 41 },
        note: "Les deux helpers sont dans ce fichier.",
      },
    ])
  })

  test("carries the version the read was taken on", () => {
    const part = read("r2", { mtime: 111, size: 222 })
    const messages = [assistant([part, text("conclusion")])]
    expect(derivedNotes(messages, [part])[0]).toMatchObject({ mtime: 111, size: 222 })
  })

  test("takes the next assistant sentence across messages", () => {
    const part = read("r3")
    const messages = [assistant([part], "msg_a1"), assistant([text("conclusion differee")], "msg_a2")]
    expect(derivedNotes(messages, [part])[0]?.note).toBe("conclusion differee")
  })

  test("skips a thought: only the visible sentence survives the message", () => {
    const part = read("r4")
    const onlyThought = [assistant([part], "msg_a1"), assistant([thought("je crois que")], "msg_a2")]
    expect(derivedNotes(onlyThought, [part])).toEqual([])
    const thenSentence = [assistant([part], "msg_a1"), assistant([thought("je crois que"), text("verifie")], "msg_a2")]
    expect(derivedNotes(thenSentence, [part])[0]?.note).toBe("verifie")
  })

  test("leaves no note when nothing follows the read", () => {
    const part = read("r5")
    expect(derivedNotes([assistant([part])], [part])).toEqual([])
    expect(derivedNotes([assistant([part]), assistant([text("x")], "msg_u")].map((m, i) => (i === 1 ? ({ ...m, info: { id: "msg_u", role: "user" } } as unknown as MessageV2.WithParts) : m)), [part])).toEqual([])
  })

  test("ignores a read that was not pruned, and a tool that is not read", () => {
    const read1 = read("r6")
    const other = tool("bash")
    const messages = [assistant([read1, other, text("conclusion")])]
    expect(derivedNotes(messages, [])).toEqual([])
    expect(derivedNotes(messages, [other])).toEqual([])
  })

  test("gives up on a read whose rendered output has no numbered lines", () => {
    const part = read("r7")
    ;(part.state as { output: string }).output = "<content>\n(End of file - total 0 lines)\n</content>"
    expect(derivedNotes([assistant([part, text("conclusion")])], [part])).toEqual([])
  })
})

describe("pruneEvents", () => {
  test("reads assistant tool calls in order, with their batch and verbatim result", () => {
    const events = pruneEvents([assistant([tool("alpha"), tool("beta")])])
    expect(events.map((event) => event.callId)).toEqual(["call_alpha", "call_beta"])
    expect(events[0].batch).toBe("msg_a1")
    expect(events[0].tool).toBe("bash")
    expect(events[0].call).toContain("alpha")
    expect(events[0].result).toBe("result of alpha")
  })

  test("ignores parts that are not assistant tool calls", () => {
    const user = { info: { id: "msg_u1", role: "user" }, parts: [tool("gamma")] } as unknown as MessageV2.WithParts
    const text = { id: "prt_text", type: "text", text: "hello" } as unknown as MessageV2.Part
    expect(pruneEvents([user, assistant([text, tool("delta")])]).map((event) => event.callId)).toEqual(["call_delta"])
  })

  test("leaves a call that never completed without a result", () => {
    const running = {
      ...tool("epsilon"),
      state: { status: "running", input: {}, time: { start: 0 } },
    } as unknown as MessageV2.ToolPart
    expect(pruneEvents([assistant([running])])[0].result).toBeUndefined()
  })

  test("bounds the call rendering it sends to Jev", () => {
    expect(pruneEvents([assistant([tool("z".repeat(5_000))])])[0].call.length).toBeLessThanOrEqual(500)
  })
})

describe("heaviestPairs", () => {
  test("spends the question budget on the heaviest pairs, in transcript order", () => {
    const pairs = [
      pair("a", 1),
      pair("b", 500),
      pair("c", 2),
      pair("d", 400),
      pair("e", 3),
      pair("f", 300),
      pair("g", 4),
      pair("h", 200),
    ]
    expect(heaviestPairs(pairs).map((entry) => entry.callId)).toEqual(["b", "d", "e", "f", "g", "h"])
  })

  test("keeps every pair when the head fits the budget", () => {
    expect(heaviestPairs([pair("a", 1), pair("b", 2)]).map((entry) => entry.callId)).toEqual(["a", "b"])
  })

  test("never exceeds the question budget", () => {
    const many = Array.from({ length: 40 }, (_, index) => pair(`p${index}`, index + 1))
    expect(heaviestPairs(many)).toHaveLength(MAX_PRUNABLE_PAIRS)
  })
})

describe("rewriteRefuted", () => {
  test("drops a fully refuted call and blanks a refuted result, leaving the rest byte-for-byte", () => {
    const { messages, pairs } = head(["keep", "noResult", "both", "never"])
    const originals = [...(messages[0].parts as MessageV2.ToolPart[])]
    const asked = [pairs[0], pairs[1], pairs[2]]
    const kept = [pairs[0], { ...pairs[1], result: undefined }, pairs[3]]
    expect(rewriteRefuted(messages, asked, kept)).toBe(1)
    const parts = messages[0].parts as MessageV2.ToolPart[]
    expect(parts.map((part) => part.callID)).toEqual(["call_keep", "call_noResult", "call_never"])
    expect(parts[0]).toBe(originals[0])
    expect(parts[1].state).toMatchObject({ output: PRUNED_MARKER })
    expect(originals[1].state).toMatchObject({ output: "result of noResult" })
    expect(parts[2]).toBe(originals[3])
  })

  test("keeps a result Jev judged load-bearing", () => {
    const { messages, pairs } = head(["solidaire"])
    const kept = JevCompaction.prune(
      pairs,
      { "call:call_solidaire": noul(1), "result:call_solidaire": noul(1) },
      0.5,
    )
    expect(rewriteRefuted(messages, pairs, kept)).toBe(0)
    expect((messages[0].parts[0] as MessageV2.ToolPart).state).toMatchObject({ output: "result of solidaire" })
  })

  test("falls back to the unchanged transcript when Jev answered nothing", () => {
    const { messages, pairs } = head(["alpha"])
    const before = messages[0].parts[0]
    expect(rewriteRefuted(messages, pairs, JevCompaction.prune(pairs, {}, 0.5))).toBe(0)
    expect(messages[0].parts).toHaveLength(1)
    expect(messages[0].parts[0]).toBe(before)
  })

  test("keeps a call whose arguments alone were refuted", () => {
    const { messages, pairs } = head(["solo"])
    const before = messages[0].parts[0]
    expect(rewriteRefuted(messages, pairs, [{ ...pairs[0], call: "" }])).toBe(0)
    expect(messages[0].parts[0]).toBe(before)
  })

  test("ignores tool calls that were never asked about", () => {
    const { messages } = head(["untouched"])
    const before = messages[0].parts[0]
    expect(rewriteRefuted(messages, [], [])).toBe(0)
    expect(messages[0].parts[0]).toBe(before)
  })

  test("asks two questions per pair, quoting the call and its result", () => {
    const { pairs } = head(["alpha"])
    const questions = JevCompaction.keepQuestions(pairs)
    expect(Object.keys(questions)).toEqual(["call:call_alpha", "result:call_alpha"])
    expect(questions["call:call_alpha"].instructions).toContain("alpha")
    expect(questions["result:call_alpha"].instructions).toContain("result of alpha")
  })
})
