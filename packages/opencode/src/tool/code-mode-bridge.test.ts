/**
 * Code mode — capability bridge contract (NORME-04/05/11).
 *
 * These tests use fake wrapped tools, so they assert the bridge itself: which ids
 * are reachable, what reaches the wrapper, and how results normalize.
 *
 * Run: bun test src/tool/code-mode-bridge.test.ts
 */
import { describe, expect, test } from "bun:test"
import {
  CODE_MODE_EXCLUSIVE_DIRECT_IDS,
  createCodeModeInvoker,
  filterExposedTools,
  isCodeModeNested,
} from "./code-mode-bridge"

const abort = new AbortController().signal

function fakeTools(calls: { id: string; args: unknown; options: Record<string, unknown> }[]) {
  const record =
    (id: string, result: unknown) =>
    async (args: unknown, options: Record<string, unknown>) => {
      calls.push({ id, args, options })
      return result
    }
  return {
    read: { execute: record("read", { output: "file contents", attachments: [{ type: "file", mime: "image/png", url: "data:image/png;base64,AA" }] }) },
    grep: { execute: record("grep", "grep output") },
    run_code: { execute: record("run_code", "should never be called") },
  }
}

describe("NORME-04 reachable subset", () => {
  test("exposes the step's tools minus run_code", () => {
    const invoker = createCodeModeInvoker({ tools: fakeTools([]), messageID: "msg_1", messages: [] })
    expect(invoker.ids.sort()).toEqual(["grep", "read"])
  })

  test("refuses an id outside the subset", async () => {
    const invoker = createCodeModeInvoker({ tools: fakeTools([]), messageID: "msg_1", messages: [] })
    await expect(invoker.call("bash", {}, abort)).rejects.toThrow('Unknown tool "bash"')
  })

  test("refuses recursion into run_code", async () => {
    const invoker = createCodeModeInvoker({ tools: fakeTools([]), messageID: "msg_1", messages: [] })
    await expect(invoker.call("run_code", {}, abort)).rejects.toThrow("run_code cannot call itself")
  })
})

describe("NORME-05 same wrapper pipeline", () => {
  test("forwards args, message id, abort signal and the nested marker", async () => {
    const calls: { id: string; args: unknown; options: Record<string, unknown> }[] = []
    const invoker = createCodeModeInvoker({ tools: fakeTools(calls), messageID: "msg_42", messages: [], runToken: "tok" })
    await invoker.call("read", { filePath: "a.ts" }, abort)
    expect(calls[0].args).toEqual({ filePath: "a.ts" })
    expect(calls[0].options.abortSignal).toBe(abort)
    expect(calls[0].options.toolCallId).toBe("msg_42:run-code:tok:1")
    expect(calls[0].options.experimental_context).toEqual({ codeModeNested: true })
  })

  test("gives parallel calls distinct synthetic ids", async () => {
    const calls: { id: string; args: unknown; options: Record<string, unknown> }[] = []
    const invoker = createCodeModeInvoker({ tools: fakeTools(calls), messageID: "msg_1", messages: [], runToken: "tok" })
    await Promise.all([invoker.call("read", {}, abort), invoker.call("read", {}, abort), invoker.call("grep", {}, abort)])
    const ids = calls.map((call) => call.options.toolCallId)
    expect(new Set(ids).size).toBe(3)
    expect(ids.every((id) => String(id).startsWith("msg_1:run-code:tok:"))).toBe(true)
  })
})

describe("result normalization", () => {
  test("keeps text output and attachments", async () => {
    const invoker = createCodeModeInvoker({ tools: fakeTools([]), messageID: "m", messages: [] })
    const result = await invoker.call("read", {}, abort)
    expect(result.output).toBe("file contents")
    expect(result.attachments).toEqual([{ type: "file", mime: "image/png", url: "data:image/png;base64,AA" }])
  })

  test("accepts a plain string result", async () => {
    const invoker = createCodeModeInvoker({ tools: fakeTools([]), messageID: "m", messages: [] })
    expect((await invoker.call("grep", {}, abort)).output).toBe("grep output")
  })

  test("serializes a non-text output instead of leaking an object", async () => {
    const invoker = createCodeModeInvoker({
      tools: { read: { execute: async () => ({ output: { nested: true } }) } },
      messageID: "m",
      messages: [],
    })
    expect((await invoker.call("read", {}, abort)).output).toBe('{"nested":true}')
  })

  test("surfaces a tool failure as a rejection", async () => {
    const invoker = createCodeModeInvoker({
      tools: { read: { execute: async () => { throw new Error("permission denied") } } },
      messageID: "m",
      messages: [],
    })
    await expect(invoker.call("read", {}, abort)).rejects.toThrow("permission denied")
  })

  test("ignores numbers and functions posing as tools", async () => {
    const invoker = createCodeModeInvoker({ tools: { weird: { execute: 42 } }, messageID: "m", messages: [] })
    await expect(invoker.call("weird", {}, abort)).rejects.toThrow('Unknown tool "weird"')
  })
})

describe("NORME-03 exclusive exposure", () => {
  test("keeps only the interaction tools next to run_code", () => {
    const exposed = filterExposedTools({
      run_code: 1,
      question: 2,
      task: 3,
      invalid: 4,
      bash: 5,
      read: 6,
      grep: 7,
      inspect_batch: 8,
    })
    expect(Object.keys(exposed).sort()).toEqual([...CODE_MODE_EXCLUSIVE_DIRECT_IDS].sort())
    expect(exposed).not.toHaveProperty("bash")
    expect(exposed).not.toHaveProperty("read")
  })

  test("is a no-op on a catalogue that already fits", () => {
    expect(filterExposedTools({ run_code: 1, question: 2 })).toEqual({ run_code: 1, question: 2 })
  })

  test("never invents a missing tool", () => {
    expect(filterExposedTools({ bash: 1 })).toEqual({})
  })
})

describe("nested marker detection", () => {
  test("only recognises the bridge's own marker", () => {
    expect(isCodeModeNested({ experimental_context: { codeModeNested: true } })).toBe(true)
    expect(isCodeModeNested({ experimental_context: { codeModeNested: false } })).toBe(false)
    expect(isCodeModeNested({ experimental_context: undefined })).toBe(false)
    expect(isCodeModeNested(undefined)).toBe(false)
    expect(isCodeModeNested("nope")).toBe(false)
  })
})
