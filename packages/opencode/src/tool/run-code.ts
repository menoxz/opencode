/**
 * Code mode — the single `run_code` tool (NORME-01/02/03/04/05/09/10/11/14).
 *
 * The model writes a program that calls the session's tools through the bridge the
 * session step injects into `ctx.extra.invokeTools`. The bridge is exactly the set
 * of tools visible to the model for that step, minus `run_code` itself, so the
 * sandbox can never reach a tool the model could not call directly (NORME-04/05).
 */
import { Effect, Schema } from "effect"
import { PositiveInt } from "@opencode-ai/core/schema"
import { Config } from "@/config/config"
import type { Invoker } from "./code-mode-bridge"
import type { NestedAttachment } from "./run-code-runtime"
import { codeModeLimits, type CodeModeConfig } from "./run-code-config"
import { formatRunOutput, resolveLimits } from "./run-code-protocol"
import { processWorkerCommand, runIsolated } from "./run-code-runtime"
import * as Tool from "./tool"
import DESCRIPTION from "./run-code.txt"

export const Parameters = Schema.Struct({
  code: Schema.String.annotate({
    description:
      "A TypeScript/JavaScript program. Call tools with `await tools.<toolId>(args)`; print with console.log; return a value to send it back. Top-level await is allowed.",
  }),
  timeout_ms: Schema.optional(PositiveInt).annotate({
    description: "Wall-clock budget for this run in milliseconds. Defaults to the configured code mode timeout.",
  }),
})

export type RunCodeOutcome = {
  title: string
  output: string
  metadata: Record<string, unknown>
  attachments?: NestedAttachment[]
}

export const UNAVAILABLE_OUTPUT =
  "code mode is unavailable in this runtime: the sandbox must re-launch the installed opencodev2 binary, and this process is not one."

/**
 * Pure execution path, separated from the Effect wrapper so the tool contract can
 * be tested without a session: resolve limits, run the sandbox, render the output
 * (NORME-08/09/10).
 */
export async function executeRunCode(input: {
  params: Schema.Schema.Type<typeof Parameters>
  config: CodeModeConfig | undefined
  invoker: Invoker
  abort: AbortSignal
  command: string[]
}): Promise<RunCodeOutcome> {
  const mode = codeModeLimits(input.config)
  const limits = resolveLimits({
    timeout_ms: input.params.timeout_ms ?? mode.timeout_ms,
    max_tool_calls: mode.max_tool_calls,
  })
  const run = await runIsolated({
    code: input.params.code,
    tools: input.invoker.ids,
    limits,
    signal: input.abort,
    call: (id, args, signal) => input.invoker.call(id, args, signal),
    command: input.command,
  })
  const output = formatRunOutput({
    logs: run.done.logs,
    value: run.done.value,
    valueTruncated: run.done.valueTruncated,
    error: run.done.error,
    calls: run.done.calls,
    durationMs: run.durationMs,
    maxLogChars: limits.maxLogChars,
  })
  // Attachments are the only non-text content that may cross back: a nested tool
  // that rendered an image must still reach the model (NORME-09).
  const attachments = run.attachments.filter((item) => item !== undefined && item.url !== undefined).slice(0, 5)
  return {
    title: `run_code: ${run.done.calls.length} tool call(s)`,
    output,
    metadata: {
      code_mode: {
        ok: run.done.ok,
        killed: run.killed,
        duration_ms: run.durationMs,
        calls: run.done.calls.map((call) => ({ tool: call.tool, ok: call.ok, duration_ms: call.durationMs })),
      },
    },
    attachments,
  }
}

export const RunCodeTool = Tool.define(
  "run_code",
  Effect.gen(function* () {
    const config = yield* Config.Service

    return {
      description: DESCRIPTION,
      parameters: Parameters,
      execute: (params: Schema.Schema.Type<typeof Parameters>, ctx: Tool.Context) =>
        Effect.gen(function* () {
          const invoker = (ctx.extra as { invokeTools?: Invoker } | undefined)?.invokeTools
          if (!invoker) {
            // Tool failures are defects by contract (Tool.Def.execute never fails);
            // the model still receives the message as the tool error.
            throw new Error("run_code needs a live session tool bridge; it cannot run outside a session step")
          }
          const resolved = processWorkerCommand()
          if ("error" in resolved) {
            // Structured unavailability (NORME-10), never a crashed step or a guessed binary.
            return {
              title: "run_code unavailable",
              output: UNAVAILABLE_OUTPUT + "\n\n" + resolved.error,
              metadata: { code_mode: { available: false } },
            }
          }
          const cfg = yield* config.get()
          return yield* Effect.promise(() =>
            executeRunCode({
              params,
              config: cfg.experimental?.code_mode,
              invoker,
              abort: ctx.abort,
              command: resolved.command,
            }),
          )
        }),
    }
  }),
)
