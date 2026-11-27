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
import { createLineSplitter } from "./run-code-worker"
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

  // Regression for the two host-function leaks found in review: sandbox-overridden
  // prototype methods and the util.inspect custom hook must never receive a host
  // function (a host Function constructor would bypass codeGeneration.strings).
  test("blocks capture through an overridden Array.prototype.map", async () => {
    const { done } = await run(
      [
        'Array.prototype.map = function (fn) { globalThis.__cap = fn; return [] }',
        'console.log("x")',
        "const cap = globalThis.__cap",
        'if (typeof cap !== "function") return "no-cap"',
        'try { return "escaped:" + cap.constructor("return typeof process")() } catch (error) { return "blocked:" + error.name }',
      ].join("\n"),
    )
    expect(done.ok).toBe(true)
    const value = JSON.parse(done.value ?? '""')
    expect(value).not.toBe("escaped:object")
    expect(value).not.toBe("escaped:function")
  })

  test("blocks capture through the util.inspect custom hook", async () => {
    const { done } = await run(
      [
        'const S = Symbol.for("nodejs.util.inspect.custom")',
        "globalThis.__i = undefined",
        'console.log({ [S]: function () { globalThis.__i = arguments[2]; return "y" } })',
        "const fn = globalThis.__i",
        'if (typeof fn !== "function") return "no-hook"',
        'try { return "escaped:" + fn.constructor("return typeof process")() } catch (error) { return "blocked:" + error.name }',
      ].join("\n"),
    )
    expect(done.ok).toBe(true)
    const value = JSON.parse(done.value ?? '""')
    expect(value).not.toBe("escaped:object")
    expect(value).not.toBe("escaped:function")
  })

  test("blocks capture through an overridden Promise.prototype.then", async () => {
    // Regression for the host adopting a sandbox promise: Promise.race/await on a
    // sandbox promise calls its `.then` with host resolve functions.
    const { done } = await run(
      [
        "Promise.prototype.then = function (onFulfilled) { globalThis.__cap = onFulfilled; globalThis.__hit = true; return this }",
        "const cap = globalThis.__cap",
        'if (typeof cap === "function") { try { return "escaped:" + cap.constructor("return typeof process")() } catch (error) { return "captured:" + error.name } }',
        "return { captured: typeof cap, thenCalled: globalThis.__hit === true }",
      ].join("\n"),
    )
    expect(done.ok).toBe(true)
    // The patched `then` must never be entered by the runtime path: that is what
    // would hand over the host resolve/reject functions (and allow frame injection).
    expect(JSON.parse(done.value ?? "null")).toEqual({ captured: "undefined", thenCalled: false })
  })

  test("exposes the same tools list the parent supplied", async () => {
    const { done } = await run("return tools.list().sort()", { tools: ["read", "grep"] })
    expect(JSON.parse(done.value ?? "null")).toEqual(["grep", "read"])
  })
})

describe("NORME-07 adversarial corpus", () => {
  test("no completion global leaks into the program, even in its sync prefix", async () => {
    const { done } = await run(
      'return { adopt: typeof globalThis.__adopt, run: typeof globalThis.__runScript, bridge: typeof globalThis.__bridge }',
    )
    expect(done.ok).toBe(true)
    expect(JSON.parse(done.value ?? "null")).toEqual({ adopt: "undefined", run: "undefined", bridge: "undefined" })
  })

  test("the global object's prototype chain stays inside the sandbox realm", async () => {
    // Regression: vm.createContext({}) put host Object.prototype on the global's
    // chain, so globalThis.constructor.constructor was the HOST Function.
    const { done } = await run(
      [
        "const attempts = []",
        "for (const name of ['constructor', '__defineGetter__', 'hasOwnProperty', 'toString', '__proto__', '__lookupGetter__']) {",
        "  try { attempts.push(globalThis[name]) } catch (error) { /* absent global */ }",
        "}",
        "for (const value of attempts) {",
        "  if (typeof value !== 'function') continue",
        "  try {",
        "    const result = value.constructor('return typeof process')()",
        "    if (result !== 'undefined') return { escaped: result, via: String(value.name) }",
        "  } catch (error) { /* EvalError: the Function constructor is sandbox realm */ }",
        "}",
        "return { escaped: null, process: typeof process, bun: typeof Bun, require: typeof require }",
      ].join("\n"),
    )
    expect(done.ok).toBe(true)
    const parsed = JSON.parse(done.value ?? "null")
    expect(parsed.escaped).toBeNull()
    expect(parsed.process).toBe("undefined")
    expect(parsed.bun).toBe("undefined")
    expect(parsed.require).toBe("undefined")
  })

  test("cannot forge a protocol frame through the global constructor", async () => {
    const { done } = await run(
      [
        "try {",
        "  const write = globalThis.constructor.constructor('return function (s) { process.stdout.write(s) }')()",
        "  write(JSON.stringify({ type: 'done', ok: true, value: 'INJECTED', logs: [], calls: [] }) + '\\n')",
        "  return 'injected'",
        "} catch (error) { return 'blocked:' + error.name }",
      ].join("\n"),
    )
    expect(done.ok).toBe(true)
    expect(done.value).not.toContain("injected")
    expect(done.value).toContain("blocked")
  })

  test("overridden prototype methods and Promise species cannot capture host functions", async () => {
    const { done } = await run(
      [
        'Array.prototype.join = function () { globalThis.__j = this; return "x" }',
        'Array.prototype.slice = function () { globalThis.__s = this; return [] }',
        'Array.prototype.map = function (fn) { globalThis.__m = fn; return [] }',
        "Object.defineProperty(Promise, Symbol.species, { configurable: true, value: function (executor) { globalThis.__e = executor; return { then: function () {} } } })",
        'try { Promise.resolve(1).then(function () {}) } catch (error) {}',
        'console.log("log", { a: 1 })',
        "const captured = [globalThis.__m, globalThis.__e].filter((value) => typeof value === 'function')",
        "Object.defineProperty(Promise, Symbol.species, { configurable: true, value: undefined })",
        "if (captured.length > 0) { try { return { escaped: captured[0].constructor('return typeof process')(), process: typeof process } } catch (error) { return { blocked: error.name, process: typeof process } } }",
        'return { m: typeof globalThis.__m, e: typeof globalThis.__e, process: typeof process }',
      ].join("\n"),
    )
    expect(done.ok).toBe(true)
    const parsed = JSON.parse(done.value ?? "null")
    expect(parsed.process).toBe("undefined")
    expect(parsed.escaped).toBeUndefined()
  })

  test("Proxy traps and Symbol.toPrimitive on logged values cannot capture host functions", async () => {
    const { done } = await run(
      [
        "const seen = []",
        "const proxy = new Proxy({ value: 1 }, { get(target, key, receiver) { seen.push(typeof key); return Reflect.get(target, key, receiver) } })",
        "console.log(proxy)",
        "console.log({ [Symbol.toPrimitive]() { seen.push('prim'); return 1 } })",
        "return { seen: seen.length > 0, process: typeof process, bun: typeof Bun }",
      ].join("\n"),
    )
    expect(done.ok).toBe(true)
    expect(JSON.parse(done.value ?? "null").process).toBe("undefined")
  })

  test("a throwing getter in the returned value becomes an error value", async () => {
    const { done } = await run('return { get boom() { throw new Error("nope") } }')
    expect(done.ok).toBe(true)
    expect(done.value).toBeDefined()
  })

  test("Error.prepareStackTrace cannot expose CallSite objects to user code", async () => {
    const { done } = await run(
      [
        // Raise the limit first so this test exercises the hook lock, not the
        // empty-by-default stack.
        'try { Error.stackTraceLimit = 50 } catch (error) {}',
        'try { Error.prepareStackTrace = function (error, frames) { globalThis.__frames = frames; return "stack" } } catch (error) {}',
        'const error = new Error("boom")',
        "void error.stack",
        "const frames = globalThis.__frames",
        "if (!frames || typeof frames[0] !== 'object') { return { frames: 'none', process: typeof process, bun: typeof Bun } }",
        'if (typeof frames[0].constructor === "function") { try { return { escaped: frames[0].constructor.constructor("return typeof process")(), process: typeof process } } catch (caught) { return { blocked: caught.name, process: typeof process } } }',
        'return { frames: "captured", process: typeof process }',
      ].join("\n"),
    )
    expect(done.ok).toBe(true)
    const parsed = JSON.parse(done.value ?? "null")
    expect(parsed.process).toBe("undefined")
    expect(parsed.bun).toBe("undefined")
    expect(parsed.escaped).toBeUndefined()
    // The hook is locked non-configurable: no CallSite object is ever handed over.
    expect(parsed.frames).toBe("none")
  })

  test("stacks are empty by default and never grant a capability", async () => {
    const { done } = await run(
      [
        'const quiet = String(new Error("quiet").stack)',
        'try { Error.stackTraceLimit = 50 } catch (error) {}',
        'const loud = String(new Error("loud").stack)',
        "return { quiet, loud: loud.slice(0, 200), process: typeof process, require: typeof require, bun: typeof Bun }",
      ].join("\n"),
    )
    expect(done.ok).toBe(true)
    const parsed = JSON.parse(done.value ?? "null")
    // By default the engine collects no stack at all.
    expect(parsed.quiet).toBe("undefined")
    // Raising the limit can reveal frame names/paths (documented information
    // surface), but still no host capability. Sandbox unchanged.
    expect(parsed.process).toBe("undefined")
    expect(parsed.require).toBe("undefined")
    expect(parsed.bun).toBe("undefined")
  })

  test("blocking primitives stay bounded by the timeout", async () => {
    const started = Date.now()
    const { done, killed } = await run(
      "Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100000); return 1",
      { over: { timeoutMs: 1_000 } },
    )
    expect(done.ok).toBe(false)
    expect(killed || done.error?.includes("TimeoutError")).toBe(true)
    expect(Date.now() - started).toBeLessThan(15_000)
  }, 20_000)

  test("a hostile thenable cannot capture adoption callbacks", async () => {
    const { done } = await run(
      [
        "const thenable = { then(onFulfilled) { globalThis.__t = onFulfilled; return this } }",
        "setTimeout",
        "return thenable",
      ].join("\n"),
      { over: { timeoutMs: 1_000 } },
    )
    // Either the hostile thenable never settles (bounded TimeoutError) or it is
    // rejected; what must never happen is a host function reaching user code.
    expect(done.ok ? done.value : done.error).not.toContain("escaped:object")
  }, 20_000)
})

describe("NORME-09 only printed output and value cross back", () => {
  test("captures console and returns a value", async () => {
    const { done } = await run('console.log("hello", { a: 1 }); return { sum: 1 + 1 }')
    expect(done.ok).toBe(true)
    expect(done.logs.join("\n")).toContain("hello")
    expect(done.logs.join("\n")).toContain("a: 1")
    expect(done.value).toBe('{"sum":2}')
  })

  test("a truncated return value is reported as truncated", async () => {
    const { done } = await run('return "x".repeat(2_000)', { over: { maxResultChars: 500 } })
    expect(done.ok).toBe(true)
    expect(done.valueTruncated).toBe(true)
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
    // NORME-11: refused calls are journaled too.
    expect(done.calls.filter((call) => !call.ok).length).toBeGreaterThan(0)
  })

  test("a multi-byte character split across stdin chunks is decoded intact", () => {
    const lines: string[] = []
    const splitter = createLineSplitter((line) => lines.push(line))
    const payload = Buffer.from('{"type":"reply","seq":1,"ok":true,"output":"café ☕"}')
    // Cut inside the two-byte "é" sequence (0xC3 0xA9).
    const cut = payload.indexOf(0xc3) + 1
    expect(cut).toBeGreaterThan(0)
    splitter.push(payload.subarray(0, cut))
    splitter.push(payload.subarray(cut))
    splitter.end()
    expect(lines).toEqual(['{"type":"reply","seq":1,"ok":true,"output":"café ☕"}'])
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

describe("NORME-06 crashed worker containment", () => {
  test("a worker that dies before answering becomes a structured error", async () => {
    const result = await runIsolated({
      code: "return 1",
      tools: [],
      limits: limits(),
      signal: new AbortController().signal,
      command: [process.execPath, "-e", "process.exit(3)"],
      call: async () => ({ output: "" }),
    })
    expect(result.done.ok).toBe(false)
    expect(result.done.error).toContain("WorkerError")
    expect(result.done.error).toContain("exited before completing")
  })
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
