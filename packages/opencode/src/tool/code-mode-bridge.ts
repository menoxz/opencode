/**
 * Code mode — capability bridge between a sandboxed program and the session's
 * tools (NORME-04/05).
 *
 * The invoker exposes exactly the wrapped tools visible to the model for the
 * current step, minus `run_code` itself (no recursion). Each call re-enters the
 * same wrapped AI-SDK tool, so schema validation, permission asks, plugin hooks
 * and truncation behave as for a direct model call. The nested marker tells the
 * wrapper that this is not a model step: context dedup/presence must not replace
 * real I/O with a "[coalesced]/[present]" notice.
 */
import type { NestedAttachment, NestedResult } from "./run-code-runtime"

export type BridgeEntry = { execute?: unknown }

export type Invoker = {
  ids: string[]
  call: (id: string, args: unknown, abort: AbortSignal) => Promise<NestedResult>
}

export type InvokerInput = {
  tools: Record<string, BridgeEntry>
  messageID: string
  messages: unknown[]
  /** Distinguishes parallel run_code runs of the same step in synthetic call ids. */
  runToken?: string
}

export function createCodeModeInvoker(input: InvokerInput): Invoker {
  let sequence = 0
  const runToken = input.runToken ?? crypto.randomUUID().slice(0, 8)
  return {
    get ids() {
      return Object.keys(input.tools).filter((id) => id !== "run_code")
    },
    call: async (id, args, abort) => {
      if (id === "run_code") throw new Error("run_code cannot call itself")
      const entry = input.tools[id]
      if (!entry || typeof entry.execute !== "function") {
        throw new Error(`Unknown tool "${id}". Use tools.list() to see the reachable tools.`)
      }
      sequence += 1
      const execute = entry.execute as (
        args: Record<string, unknown>,
        options: Record<string, unknown>,
      ) => Promise<unknown>
      const result = await execute(args as Record<string, unknown>, {
        toolCallId: `${input.messageID}:run-code:${runToken}:${sequence}`,
        messages: input.messages,
        abortSignal: abort,
        experimental_context: { codeModeNested: true },
      })
      const raw = typeof result === "string" ? result : (result as { output?: unknown }).output
      const output = typeof raw === "string" ? raw : JSON.stringify(raw ?? "")
      const attachments =
        typeof result === "string" ? undefined : (result as { attachments?: NestedAttachment[] }).attachments
      return { output, attachments }
    },
  }
}

/**
 * Direct tools kept next to `run_code` in the exclusive mode (NORME-03): user
 * interaction and delegation stay native so the TUI keeps its predictable
 * behaviours, everything else is reached through the bridge. `invalid` is the
 * fallback the model gets for an unknown tool name.
 */
export const CODE_MODE_EXCLUSIVE_DIRECT_IDS = ["run_code", "question", "task", "invalid"] as const

/** Keep only the exclusive-mode direct tools; the bridge keeps the full catalogue. */
export function filterExposedTools<T>(tools: Record<string, T>): Record<string, T> {
  const direct = new Set<string>(CODE_MODE_EXCLUSIVE_DIRECT_IDS)
  return Object.fromEntries(Object.entries(tools).filter(([id]) => direct.has(id)))
}

/** True when a wrapped tool call was issued by the code-mode bridge, not by the model. */
export function isCodeModeNested(options: unknown): boolean {
  const context = (options as { experimental_context?: unknown } | undefined)?.experimental_context
  return typeof context === "object" && context !== null && (context as { codeModeNested?: unknown }).codeModeNested === true
}
