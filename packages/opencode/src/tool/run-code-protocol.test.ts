/**
 * Code mode — protocol and pure helper tests (NORME-01/08/09/10/14).
 *
 * Run: bun test src/tool/run-code-protocol.test.ts
 */
import { describe, expect, test } from "bun:test"
import {
  DEFAULT_LIMITS,
  classifyError,
  decodeLine,
  encodeLine,
  formatRunOutput,
  isOwnBinary,
  isWorkerInvocation,
  resolveLimits,
  serializeValue,
  workerCommand,
} from "./run-code-protocol"
import { codeModeEnabled, codeModeExclusive, codeModeLimits, codeModeMode } from "./run-code-config"
import { SECURITY_GATED_TOOLS } from "./security"
import DESCRIPTION from "./run-code.txt"

describe("NORME-01 activation", () => {
  test("is off by default", () => {
    expect(codeModeEnabled({})).toBe(false)
    expect(codeModeEnabled({ flag: false, config: undefined })).toBe(false)
    expect(codeModeEnabled({ config: false })).toBe(false)
    expect(codeModeEnabled({ config: { enabled: false } })).toBe(false)
  })

  test("activates by env flag, config boolean or config.enabled", () => {
    expect(codeModeEnabled({ flag: true })).toBe(true)
    expect(codeModeEnabled({ config: true })).toBe(true)
    expect(codeModeEnabled({ config: { enabled: true } })).toBe(true)
  })

  test("config tuning never activates on its own", () => {
    expect(codeModeEnabled({ config: { timeout_ms: 5_000 } })).toBe(false)
    expect(codeModeLimits({ timeout_ms: 5_000, max_tool_calls: 3 })).toEqual({ timeout_ms: 5_000, max_tool_calls: 3 })
    expect(codeModeLimits(true)).toEqual({})
  })
})

describe("NORME-03 exposure mode", () => {
  test("mode defaults to additive and parses exclusive", () => {
    expect(codeModeMode(undefined)).toBe("additive")
    expect(codeModeMode(true)).toBe("additive")
    expect(codeModeMode({ enabled: true })).toBe("additive")
    expect(codeModeMode({ mode: "additive" })).toBe("additive")
    expect(codeModeMode({ enabled: true, mode: "exclusive" })).toBe("exclusive")
    expect(codeModeMode({ enabled: true, mode: "nonsense" as never })).toBe("additive")
  })

  test("exclusive needs the opt-in AND a visible run_code", () => {
    const exclusive = { enabled: true, mode: "exclusive" as const }
    expect(codeModeExclusive({ config: exclusive, runCodeVisible: true })).toBe(true)
    expect(codeModeExclusive({ flag: true, config: exclusive, runCodeVisible: true })).toBe(true)
    // No run_code to keep (eval mode, agent disabling): fall back to additive.
    expect(codeModeExclusive({ config: exclusive, runCodeVisible: false })).toBe(false)
    // Additive opt-ins never filter the catalogue.
    expect(codeModeExclusive({ config: true, runCodeVisible: true })).toBe(false)
    expect(codeModeExclusive({ config: { enabled: true }, runCodeVisible: true })).toBe(false)
    expect(codeModeExclusive({ config: undefined, runCodeVisible: true })).toBe(false)
  })
})

describe("NORME-13 security gating", () => {
  test("run_code is gated like bash and write", () => {
    expect(SECURITY_GATED_TOOLS.has("run_code")).toBe(true)
    expect(SECURITY_GATED_TOOLS.has("write")).toBe(true)
    // The bash tool's id is "bash"; the old literal "shell" matched no tool.
    expect(SECURITY_GATED_TOOLS.has("bash")).toBe(true)
    expect(SECURITY_GATED_TOOLS.has("shell")).toBe(false)
  })
})

describe("NORME-08 bounds", () => {
  test("clamps a hostile timeout and call budget", () => {
    expect(resolveLimits(undefined)).toEqual(DEFAULT_LIMITS)
    expect(resolveLimits({ timeout_ms: 10 }).timeoutMs).toBe(1_000)
    expect(resolveLimits({ timeout_ms: 10_000_000 }).timeoutMs).toBe(300_000)
    expect(resolveLimits({ max_tool_calls: 0 }).maxCalls).toBe(1)
    expect(resolveLimits({ max_tool_calls: 10_000 }).maxCalls).toBe(500)
    expect(resolveLimits({ timeout_ms: Number.NaN }).timeoutMs).toBe(DEFAULT_LIMITS.timeoutMs)
  })
})

describe("NORME-06 worker command", () => {
  test("built binary re-launches itself with the worker flag", () => {
    expect(workerCommand({ execPath: "C:/bin/opencodev2.exe" })).toEqual(["C:/bin/opencodev2.exe", "--code-mode-worker"])
  })

  test("recognises its own binary and refuses to guess another one", () => {
    expect(isOwnBinary("C:/bin/opencodev2.exe")).toBe(true)
    expect(isOwnBinary("/usr/local/bin/opencode")).toBe(true)
    expect(isOwnBinary("C:/Program Files/nodejs/node.exe")).toBe(false)
    expect(isOwnBinary("/usr/bin/bun")).toBe(false)
  })

  test("source checkout re-launches Bun on the TypeScript entrypoint", () => {
    expect(workerCommand({ execPath: "bun", devEntry: "C:/repo/src/index.ts" })).toEqual([
      "bun",
      "--conditions=browser",
      "C:/repo/src/index.ts",
      "--code-mode-worker",
    ])
  })

  test("detects the worker invocation before yargs", () => {
    expect(isWorkerInvocation(["--code-mode-worker"])).toBe(true)
    expect(isWorkerInvocation(["serve", "--code-mode-worker"])).toBe(true)
    expect(isWorkerInvocation(["serve"])).toBe(false)
  })
})

describe("NORME-09 serialization", () => {
  test("serializes primitives, arrays and objects", () => {
    expect(serializeValue({ a: 1, b: [true, "x"] }, 1_000)).toEqual({ text: '{"a":1,"b":[true,"x"]}', truncated: false })
    expect(serializeValue(undefined, 1_000)).toEqual({ truncated: false })
    expect(serializeValue(42, 1_000)).toEqual({ text: "42", truncated: false })
  })

  test("marks cycles, functions and deep values instead of throwing", () => {
    const cyclic: Record<string, unknown> = { name: "root" }
    cyclic.self = cyclic
    const text = serializeValue(cyclic, 10_000).text ?? ""
    expect(text).toContain("[Circular]")
    expect(serializeValue({ fn: () => 1 }, 10_000).text).toContain("[Function]")
    let deep: Record<string, unknown> = {}
    const root = deep
    for (let index = 0; index < 10; index++) {
      const next: Record<string, unknown> = {}
      deep.next = next
      deep = next
    }
    expect(serializeValue(root, 10_000).text).toContain("[Truncated: depth]")
  })

  test("truncates to the result budget", () => {
    const value = serializeValue("x".repeat(500), 20)
    expect(value.truncated).toBe(true)
    expect(value.text?.endsWith("…")).toBe(true)
  })
})

describe("NORME-10 error classification", () => {
  test("names the failure kind", () => {
    expect(classifyError(new TypeError("nope"))).toBe("TypeError: nope")
    expect(classifyError(Object.assign(new Error("slow"), { code: "ERR_SCRIPT_EXECUTION_TIMEOUT" }))).toContain("TimeoutError")
    expect(classifyError("plain")).toBe("Error: plain")
  })
})

describe("NORME-09/14 output formatting", () => {
  const base = { logs: [] as string[], calls: [] as [], durationMs: 12, maxLogChars: 100 }
  test("returns a value", () => {
    expect(formatRunOutput({ ...base, value: '{"ok":true}', calls: [{ tool: "read", ok: true, durationMs: 1 }] })).toContain("=> {\"ok\":true}")
  })

  test("reports an empty run explicitly", () => {
    expect(formatRunOutput(base)).toBe("(no output)")
  })

  test("reports a truncated return value", () => {
    expect(formatRunOutput({ ...base, value: '"xxxx…"', valueTruncated: true })).toContain("(return value truncated)")
  })

  test("keeps the tool-call journal and bounds the logs", () => {
    const output = formatRunOutput({
      ...base,
      logs: ["x".repeat(200)],
      error: "TimeoutError: killed",
      calls: [{ tool: "read", ok: true, durationMs: 1 }, { tool: "grep", ok: false, durationMs: 2 }],
    })
    expect(output).toContain("run_code failed: TimeoutError: killed")
    expect(output).toContain("1/2 tool call(s)")
    expect(output).toContain("logs truncated")
  })
})

describe("NORME-14 prompt cost", () => {
  test("the description is a stable, schema-free contract", () => {
    // One constant, no per-tool schema dump: the model discovers ids with tools.list().
    expect(DESCRIPTION.length).toBeLessThan(2_500)
    expect(DESCRIPTION).toContain("tools.list()")
    expect(DESCRIPTION.toLowerCase()).toContain("isolated")
    // No schema dump: not a single parameter name from a tool schema is listed
    // wholesale (the one example uses a real tool arg, which is the point).
    expect(DESCRIPTION).not.toContain('"inputSchema"')
    expect(DESCRIPTION).not.toContain("JSONSchema")
  })
})

describe("wire framing", () => {
  test("round-trips a line", () => {
    expect(decodeLine(encodeLine({ type: "done", logs: [] }))).toEqual({ type: "done", logs: [] })
    expect(decodeLine("not json")).toBeUndefined()
  })
})
