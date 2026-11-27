/**
 * Code mode — shared wire protocol and pure helpers (NORME-06/07/08/10/14).
 *
 * The parent process (opencode server) spawns one child per `run_code` call and
 * speaks this line-delimited JSON protocol with it. Nothing in this module touches
 * the host: it is pure data so both sides, and the tests, share one definition.
 */
export const WORKER_FLAG = "--code-mode-worker"
export const WORKER_ENV = "OPENCODE_CODE_MODE_WORKER"

export type Limits = {
  /** Wall-clock budget of one run, parent-enforced by killing the child (NORME-06/08). */
  timeoutMs: number
  /** Hard cap on bridged tool calls (NORME-08). */
  maxCalls: number
  /** Cap on captured console bytes (NORME-08/09). */
  maxLogChars: number
  /** Cap on the serialized return value (NORME-08/09). */
  maxResultChars: number
}

export const DEFAULT_LIMITS: Limits = {
  timeoutMs: 60_000,
  maxCalls: 50,
  maxLogChars: 20_000,
  maxResultChars: 16_000,
}

export const LIMIT_BOUNDS = {
  timeoutMs: { min: 1_000, max: 300_000 },
  maxCalls: { min: 1, max: 500 },
  maxLogChars: { min: 1_000, max: 200_000 },
  maxResultChars: { min: 500, max: 200_000 },
} as const

const clamp = (value: number | undefined, fallback: number, min: number, max: number) => {
  if (value === undefined || !Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(min, Math.floor(value)))
}

/** Pure limit resolution, clamped so a config mistake cannot disable the bounds (NORME-08). */
export function resolveLimits(input?: { timeout_ms?: number; max_tool_calls?: number }): Limits {
  return {
    timeoutMs: clamp(input?.timeout_ms, DEFAULT_LIMITS.timeoutMs, LIMIT_BOUNDS.timeoutMs.min, LIMIT_BOUNDS.timeoutMs.max),
    maxCalls: clamp(input?.max_tool_calls, DEFAULT_LIMITS.maxCalls, LIMIT_BOUNDS.maxCalls.min, LIMIT_BOUNDS.maxCalls.max),
    maxLogChars: DEFAULT_LIMITS.maxLogChars,
    maxResultChars: DEFAULT_LIMITS.maxResultChars,
  }
}

export type RunRequest = { type: "run"; code: string; tools: string[]; limits: Limits }
export type CallRequest = { type: "call"; seq: number; tool: string; args: unknown }
export type CallReply = { type: "reply"; seq: number; ok: boolean; output?: string; error?: string }
export type CallLog = { tool: string; ok: boolean; durationMs: number }
export type Done = {
  type: "done"
  ok: boolean
  /** Serialized return value; absent when the code returned undefined (NORME-09). */
  value?: string
  /** True when `value` was cut to the result budget; the renderer says so (NORME-08). */
  valueTruncated?: boolean
  /** Human-readable failure; classified by `classifyError` (NORME-10). */
  error?: string
  /** Captured console lines, already bounded to `maxLogChars` (NORME-08/09). */
  logs: string[]
  calls: CallLog[]
}

export function encodeLine(message: unknown): string {
  return JSON.stringify(message) + "\n"
}

export function decodeLine(line: string): unknown {
  try {
    return JSON.parse(line)
  } catch {
    return undefined
  }
}

// Frame guards: a malformed or truncated frame is ignored rather than trusted, so
// a desynced pipe cannot make the parent act on partial JSON.
const asRecord = (value: unknown): Record<string, unknown> | undefined =>
  value !== null && typeof value === "object" ? (value as Record<string, unknown>) : undefined

export function isRunRequest(value: unknown): value is RunRequest {
  const message = asRecord(value)
  if (!message || message.type !== "run" || typeof message.code !== "string") return false
  if (!Array.isArray(message.tools) || !message.tools.every((tool) => typeof tool === "string")) return false
  const limits = asRecord(message.limits)
  return (
    limits !== undefined &&
    typeof limits.timeoutMs === "number" &&
    typeof limits.maxCalls === "number" &&
    typeof limits.maxLogChars === "number" &&
    typeof limits.maxResultChars === "number"
  )
}

export function isCallRequest(value: unknown): value is CallRequest {
  const message = asRecord(value)
  return message !== undefined && message.type === "call" && typeof message.seq === "number" && typeof message.tool === "string"
}

export function isCallReply(value: unknown): value is CallReply {
  const message = asRecord(value)
  return (
    message !== undefined &&
    message.type === "reply" &&
    typeof message.seq === "number" &&
    typeof message.ok === "boolean" &&
    (message.output === undefined || typeof message.output === "string") &&
    (message.error === undefined || typeof message.error === "string")
  )
}

export function isDone(value: unknown): value is Done {
  const message = asRecord(value)
  if (!message || message.type !== "done" || typeof message.ok !== "boolean") return false
  if (!Array.isArray(message.logs) || !Array.isArray(message.calls)) return false
  return (message.value === undefined || typeof message.value === "string") && (message.error === undefined || typeof message.error === "string")
}

/**
 * Command line that re-launches this executable as the isolated worker (NORME-06).
 * A built binary runs itself with the worker flag; a source checkout re-launches Bun
 * on the TypeScript entrypoint, mirroring `DevSource.runner` so a source edit is
 * picked up without a rebuild.
 */
/** True when the running executable is an opencodev2 binary that can re-exec itself. */
export function isOwnBinary(execPath: string): boolean {
  return /(?:opencodev2|opencode)(?:\.exe)?$/i.test(execPath)
}

export function workerCommand(input: { execPath: string; devEntry?: string }): string[] {
  if (input.devEntry) return [input.execPath, "--conditions=browser", input.devEntry, WORKER_FLAG]
  // A built binary re-executes itself. Never guess another binary from PATH: an
  // old installed CLI has no worker interception, so the call would hang or boot
  // a CLI instead of a sandbox (run-code-runtime rejects that case explicitly).
  return [input.execPath, WORKER_FLAG]
}

/** True when this process was started as the isolated worker (index.ts intercepts before yargs). */
export function isWorkerInvocation(argv: readonly string[]): boolean {
  return argv.includes(WORKER_FLAG)
}

const MAX_DEPTH = 6
const MAX_ITEMS = 100
const MAX_STRING = 4_000

// Host intrinsics captured once: serialization runs host code over sandbox values,
// so it must never dispatch through a prototype the sandbox can override.
const HOST_ARRAY_SLICE = Array.prototype.slice
const HOST_OBJECT_KEYS = Object.keys

function cloneValue(value: unknown, depth: number, seen: WeakSet<object>): unknown {
  if (value === null) return null
  const kind = typeof value
  if (kind === "string") return (value as string).length > MAX_STRING ? (value as string).slice(0, MAX_STRING) + "…" : value
  if (kind === "number" || kind === "boolean") return value
  if (kind === "bigint") return String(value)
  if (kind === "undefined") return undefined
  if (kind === "function") return "[Function]"
  if (kind === "symbol") return String(value)
  if (kind !== "object") return Object.prototype.toString.call(value)
  const object = value as object
  if (seen.has(object)) return "[Circular]"
  if (depth >= MAX_DEPTH) return "[Truncated: depth]"
  seen.add(object)
  try {
    if (Object.prototype.toString.call(object) === "[object Date]") {
      try {
        return Date.prototype.toISOString.call(object as Date)
      } catch {
        return "[Date]"
      }
    }
    if (Array.isArray(object)) {
      const length = Math.min(Number(object.length) || 0, MAX_ITEMS)
      const items: unknown[] = []
      for (let index = 0; index < length; index++) items.push(cloneValue(object[index], depth + 1, seen))
      return items
    }
    const output: Record<string, unknown> = {}
    const keys = HOST_ARRAY_SLICE.call(HOST_OBJECT_KEYS(object), 0, MAX_ITEMS) as string[]
    for (const key of keys) {
      output[key] = cloneValue((object as Record<string, unknown>)[key], depth + 1, seen)
    }
    return output
  } finally {
    seen.delete(object)
  }
}

/**
 * Serialize a value crossing the sandbox boundary into data only (NORME-07/09/10):
 * primitives, plain objects and arrays up to depth/item/string caps, cycles marked.
 */
export function serializeValue(value: unknown, maxChars: number): { text?: string; truncated: boolean } {
  if (value === undefined) return { truncated: false }
  let json: string | undefined
  try {
    json = JSON.stringify(cloneValue(value, 0, new WeakSet()))
  } catch {
    return { text: Object.prototype.toString.call(value).slice(0, maxChars), truncated: true }
  }
  if (json === undefined) return { truncated: false }
  if (json.length <= maxChars) return { text: json, truncated: false }
  return { text: json.slice(0, maxChars) + "…", truncated: true }
}

/** Classify a sandbox failure so the model reads a stable kind, not a raw stack (NORME-10). */
export function classifyError(error: unknown): string {
  // Reading properties of a sandbox object runs sandbox getters, which may throw;
  // an error classification must never turn into a second failure (NORME-10).
  try {
    if (error && typeof error === "object") {
      const name = typeof (error as { name?: unknown }).name === "string" ? (error as { name: string }).name : "Error"
      const code = typeof (error as { code?: unknown }).code === "string" ? (error as { code: string }).code : undefined
      const message =
        typeof (error as { message?: unknown }).message === "string"
          ? (error as { message: string }).message
          : Object.prototype.toString.call(error)
      if (code === "ERR_SCRIPT_EXECUTION_TIMEOUT") return `TimeoutError: ${message}`
      return `${name}: ${message}`
    }
    if (typeof error === "string") return `Error: ${error}`
    return `Error: ${Object.prototype.toString.call(error)}`
  } catch {
    return "Error: (unreadable error object)"
  }
}

/**
 * Render the model-facing tool output. Only captured logs, the returned value and a
 * one-line summary cross back into the model context (NORME-09).
 */
export function formatRunOutput(input: {
  logs: string[]
  value?: string
  valueTruncated?: boolean
  error?: string
  calls: CallLog[]
  durationMs: number
  maxLogChars: number
}): string {
  const sections: string[] = []
  if (input.logs.length > 0) {
    let logs = input.logs.join("\n")
    if (logs.length > input.maxLogChars) logs = logs.slice(0, input.maxLogChars) + "\n… (logs truncated)"
    sections.push(logs)
  }
  if (input.value !== undefined) {
    sections.push(`=> ${input.value}${input.valueTruncated ? "\n(return value truncated)" : ""}`)
  }
  if (input.error !== undefined) {
    sections.push(`run_code failed: ${input.error}`)
  } else if (input.value === undefined && input.logs.length === 0) {
    sections.push("(no output)")
  }
  if (input.calls.length > 0) {
    const completed = input.calls.filter((call) => call.ok).length
    sections.push(`run_code: ${completed}/${input.calls.length} tool call(s), ${Math.round(input.durationMs)} ms`)
  } else if (input.error !== undefined) {
    sections.push(`run_code: 0 tool call(s), ${Math.round(input.durationMs)} ms`)
  }
  return sections.join("\n\n")
}
