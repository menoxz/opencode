/**
 * Code mode — real sandbox process tests (NORME-06/07/08/09/10/12/15).
 *
 * Every test spawns the actual worker script in its own process, so what is
 * asserted here is the isolation boundary itself, not a stub of it.
 *
 * Run: bun test src/tool/run-code-sandbox.test.ts
 */
import { describe, expect, test } from "bun:test"
import path from "node:path"
import { DEFAULT_LIMITS, resolveLimits } from "./run-code-protocol"
import { runIsolated, workerEnv, type NestedResult } from "./run-code-runtime"

const WORKER = path.join(import.meta.dir, "run-code-worker.ts")
const COMMAND = [process.execPath, WORKER]

const limits = (over: Partial<typeof DEFAULT_LIMITS> = {}) => ({ ...DEFAULT_LIMITS, timeoutMs: 10_000, ...over })

async function run(
  code: string,
  input: { call?: (id: string, args: unknown) => Promise<NestedResult>; tools?: string[]; over?: Partial<typeof DEFAULT_LIMITS> } = {},
) {
  const controller = new AbortController()
  const result = await runIsolated({
    code,
    tools: input.tools ?? ["read", "grep"],
    limits: limits(input.over),
    signal: controller.signal,
    command: COMMAND,
    call: input.call ?? (async () => ({ output: "tool-output" })),
  })
  return { ...result, controller }
}

describe("NORME-07 capability surface", () => {
  test("has no host globals", async () => {
    const { done } = await run(
      "return [typeof process, typeof require, typeof fetch, typeof Bun, typeof setTimeout, typeof globalThis.__bridge]",
    )
    expect(done.ok).toBe(true)
    expect(JSON.parse(done.value ?? "null")).toEqual(["undefined", "undefined", "undefined", "undefined", "undefined", "undefined"])
  })

  test("blocks the classic constructor escape", async () => {
    const { done } = await run('const f = tools.list; return typeof f.constructor("return process")()')
    expect(done.ok).toBe(false)
    expect(done.error).toContain("EvalError")
  })

  test("cannot reach the deleted bridge", async () => {
    const { done } = await run("return typeof globalThis.__bridge")
    expect(done.ok).toBe(true)
    expect(JSON.parse(done.value ?? "null")).toBe("undefined")
  })

  test("exposes the same tools list the parent supplied", async () => {
    const { done } = await run("return tools.list().sort()", { tools: ["read", "grep"] })
    expect(JSON.parse(done.value ?? "null")).toEqual(["grep", "read"])
  })
})

describe("NORME-09 only printed output and value cross back", () => {
  test("captures console and returns a value", async () => {
    const { done } = await run('console.log("hello", { a: 1 }); return { sum: 1 + 1 }')
    expect(done.ok).toBe(true)
    expect(done.logs.join("\n")).toContain("hello")
    expect(done.logs.join("\n")).toContain("a: 1")
    expect(done.value).toBe('{"sum":2}')
  })

  test("intermediate tool results do not enter the output unless printed", async () => {
    const huge = "x".repeat(5_000)
    const { done } = await run('const a = await tools.read({ filePath: "a" }); return a.length', {
      call: async () => ({ output: huge }),
    })
    expect(done.value).toBe("5000")
    expect(JSON.stringify(done)).not.toContain(huge)
  })
})

describe("NORME-05 bridged calls reach the parent pipeline", () => {
  test("passes the tool id and arguments through", async () => {
    const seen: { id: string; args: unknown }[] = []
    const { done } = await run('const out = await tools.read({ filePath: "README.md", limit: 5 }); return out', {
      call: async (id, args) => {
        seen.push({ id, args })
        return { output: "contents" }
      },
    })
    expect(done.ok).toBe(true)
    expect(seen).toEqual([{ id: "read", args: { filePath: "README.md", limit: 5 } }])
    expect(done.value).toBe('"contents"')
  })

  test("surfaces a refused call as a tool error, catchable by the program", async () => {
    const { done } = await run(
      'try { await tools.read({ filePath: "x" }) } catch (error) { return "caught: " + error.message }',
      { call: async () => { throw new Error("PermissionDenied: read is denied") } },
    )
    expect(done.ok).toBe(true)
    expect(done.value).toContain("caught: read: PermissionDenied: read is denied")
  })

  test("unknown tools are refused by the parent and by the stub", async () => {
    const { done } = await run('return await tools.nope({})')
    expect(done.ok).toBe(false)
    expect(done.error).toContain("tools.nope is not a function")
  })
})

describe("NORME-08 bounds", () => {
  test("a synchronous infinite loop trips the vm timeout", async () => {
    const { done } = await run("while (true) {}", { over: { timeoutMs: 1_000 } })
    expect(done.ok).toBe(false)
    expect(done.error).toContain("TimeoutError")
  })

  test("an async loop that starves the event loop is killed by the parent", async () => {
    const started = Date.now()
    const { done, killed } = await run("while (true) { await null }", { over: { timeoutMs: 1_000 } })
    expect(done.ok).toBe(false)
    expect(killed).toBe(true)
    expect(done.error).toContain("TimeoutError")
    expect(Date.now() - started).toBeLessThan(10_000)
  }, 15_000)

  test("the tool-call budget is enforced", async () => {
    const { done } = await run("for (let i = 0; i < 5; i++) await tools.read({ filePath: 'a' }); return 1", {
      over: { maxCalls: 2 },
    })
    expect(done.ok).toBe(false)
    expect(done.error).toContain("Too many tool calls")
  })

  test("logs are bounded", async () => {
    const { done } = await run('for (let i = 0; i < 200; i++) console.log("line", i, "x".repeat(200)); return "done"', {
      over: { maxLogChars: 1_000 },
    })
    expect(done.ok).toBe(true)
    expect(done.logs.join("\n").length).toBeLessThan(2_000)
    expect(done.logs.join("\n")).toContain("logs truncated")
  })
})

describe("NORME-10 errors are values", () => {
  test("syntax errors come back as a readable error", async () => {
    const { done } = await run("const = ;")
    expect(done.ok).toBe(false)
    expect(done.error).toContain("SyntaxError")
  })

  test("an uncaught throw is reported", async () => {
    const { done } = await run('throw new RangeError("boom")')
    expect(done.ok).toBe(false)
    expect(done.error).toBe("RangeError: boom")
  })
})

describe("NORME-12 cancellation", () => {
  test("abort kills the sandbox", async () => {
    const controller = new AbortController()
    setTimeout(() => controller.abort(), 150)
    const result = await runIsolated({
      code: "await tools.read({ filePath: 'a' }); return 1",
      tools: ["read"],
      limits: limits(),
      signal: controller.signal,
      command: COMMAND,
      call: () => new Promise<NestedResult>(() => undefined),
    })
    expect(result.killed).toBe(true)
    expect(result.done.error).toContain("AbortError")
  })
})

describe("NORME-15 statelessness", () => {
  test("nothing survives between two runs", async () => {
    const first = await run("globalThis.leak = 42; return typeof globalThis.leak")
    expect(first.done.value).toBe('"number"')
    const second = await run("return typeof globalThis.leak")
    expect(second.done.value).toBe('"undefined"')
  })
})

describe("NORME-06 real CLI entrypoint", () => {
  test("the built-entrypoint command routes --code-mode-worker to the sandbox", async () => {
    const entry = path.resolve(import.meta.dir, "..", "index.ts")
    const result = await runIsolated({
      code: "return 7 * 6",
      tools: [],
      limits: limits(),
      signal: new AbortController().signal,
      command: [process.execPath, "--conditions=browser", entry, "--code-mode-worker"],
      call: async () => ({ output: "" }),
    })
    expect(result.done.ok).toBe(true)
    expect(result.done.value).toBe("42")
  }, 60_000)
})

describe("worker environment", () => {
  test("never forwards credentials", () => {
    const env = workerEnv({ PATH: "/bin", OPENCODE_GO_API_KEY: "secret", ANTHROPIC_API_KEY: "secret", HOME: "/root" })
    expect(env.PATH).toBe("/bin")
    expect(env.HOME).toBe("/root")
    expect(env.OPENCODE_GO_API_KEY).toBeUndefined()
    expect(env.ANTHROPIC_API_KEY).toBeUndefined()
    expect(env.OPENCODE_CODE_MODE_WORKER).toBe("1")
  })
})

describe("limit resolution used by the tool", () => {
  test("never allows a zero-timeout sandbox", () => {
    expect(resolveLimits({ timeout_ms: 0 }).timeoutMs).toBe(1_000)
  })
})
