/**
 * Code mode — tool execution contract (NORME-08/09/10/11).
 *
 * Exercises the real worker process through executeRunCode plus a fake invoker, so
 * the tool's output/metadata/limits contract is covered without a live session.
 *
 * Run: bun test src/tool/run-code-tool.test.ts
 */
import { describe, expect, test } from "bun:test"
import path from "node:path"
import type { Invoker } from "./code-mode-bridge"
import { UNAVAILABLE_OUTPUT, executeRunCode } from "./run-code"
import { processWorkerCommand } from "./run-code-runtime"

const WORKER = [process.execPath, path.join(import.meta.dir, "run-code-worker.ts")]
const abort = new AbortController().signal

function invoker(call: Invoker["call"], ids: string[] = ["read"]): Invoker {
  return { ids, call }
}

describe("executeRunCode", () => {
  test("renders logs, the value and the call journal", async () => {
    const outcome = await executeRunCode({
      params: { code: 'console.log("hello"); const out = await tools.read({ filePath: "a" }); return out.length' },
      config: undefined,
      invoker: invoker(async () => ({ output: "12345" })),
      abort,
      command: WORKER,
    })
    expect(outcome.output).toContain("hello")
    expect(outcome.output).toContain("=> 5")
    expect(outcome.title).toBe("run_code: 1 tool call(s)")
    expect((outcome.metadata.code_mode as { calls: unknown[] }).calls).toHaveLength(1)
  })

  test("turns a failed bridged call into an errored outcome, not a crash", async () => {
    const outcome = await executeRunCode({
      params: { code: "await tools.read({})" },
      config: undefined,
      invoker: invoker(async () => {
        throw new Error("read refused by permission")
      }),
      abort,
      command: WORKER,
    })
    expect(outcome.output).toContain("run_code failed")
    expect(outcome.output).toContain("read refused by permission")
    expect((outcome.metadata.code_mode as { ok: boolean }).ok).toBe(false)
  })

  test("keeps nested attachments bounded", async () => {
    const outcome = await executeRunCode({
      params: { code: "await tools.read({}); return 1" },
      config: undefined,
      invoker: invoker(async () => ({
        output: "x",
        attachments: Array.from({ length: 8 }, (_, index) => ({
          type: "file" as const,
          mime: "image/png",
          url: `data:image/png;base64,${index}`,
        })),
      })),
      abort,
      command: WORKER,
    })
    expect(outcome.attachments).toHaveLength(5)
  })

  test("applies the configured timeout and reports it as a value", async () => {
    const outcome = await executeRunCode({
      params: { code: "while (true) {}", timeout_ms: 1_000 },
      config: undefined,
      invoker: invoker(async () => ({ output: "" })),
      abort,
      command: WORKER,
    })
    expect(outcome.output).toContain("TimeoutError")
  }, 20_000)
})

describe("runtime availability", () => {
  test("a runtime that cannot re-exec reports structured unavailability", () => {
    // In the test process process.execPath is bun, and no source entrypoint is
    // detected: the tool must refuse with an actionable message, never guess a
    // binary from PATH.
    const resolved = processWorkerCommand()
    expect("error" in resolved ? typeof resolved.error : "unexpected").toBe("string")
    expect(UNAVAILABLE_OUTPUT).toContain("unavailable")
  })
})
