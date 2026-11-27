/**
 * Code mode — parent side of the isolation boundary (NORME-06/08/10/12).
 *
 * One child process per `run_code` call. The parent speaks the line protocol from
 * `run-code-protocol.ts`, executes bridged tool calls through the session's real
 * tool pipeline, and enforces the wall-clock budget by killing the child. The
 * parent's event loop can therefore never be blocked by user code (NORME-06).
 */
import { spawn } from "node:child_process"
import path from "node:path"
import { StringDecoder } from "node:string_decoder"
import * as Log from "@opencode-ai/core/util/log"
import { DevSource } from "@/dev/source"
import * as P from "./run-code-protocol"

const log = Log.create({ service: "run-code" })

/** Extra time granted to the child to flush its done frame before the kill. */
const KILL_GRACE_MS = 1_500

export type NestedAttachment = { type: "file"; mime: string; url: string; filename?: string }
export type NestedResult = { output: string; attachments?: NestedAttachment[] }
export type BridgeCall = (id: string, args: unknown, signal: AbortSignal) => Promise<NestedResult>

export type IsolatedRun = {
  done: P.Done
  durationMs: number
  attachments: NestedAttachment[]
  /** True when the process was force-terminated (timeout or abort), not when it reported an error. */
  killed: boolean
}

export type RunIsolatedInput = {
  code: string
  tools: string[]
  limits: P.Limits
  signal: AbortSignal
  call: BridgeCall
  command?: string[]
  cwd?: string
}

export type WorkerResolution = { command: string[] } | { error: string }

/**
 * Re-launch this executable as the isolated worker (NORME-06). A source checkout
 * re-launches Bun on the TypeScript entrypoint; a built binary re-executes itself.
 * Any other runtime (node, a wrapper script) is rejected with an actionable error
 * instead of spawning an unknown `opencodev2` from PATH.
 */
export function processWorkerCommand(): WorkerResolution {
  const root = DevSource.root()
  if (root) {
    // Source checkout: run the worker script directly. It is self-contained
    // (protocol + vm only), so loading the full CLI entrypoint would add its whole
    // import graph to every run for nothing.
    return { command: [process.execPath, path.join(import.meta.dir, "run-code-worker.ts")] }
  }
  if (!P.isOwnBinary(process.execPath)) {
    return {
      error:
        `code mode cannot start its sandbox: the running executable (${path.basename(process.execPath)}) is not an opencodev2 binary and no source entrypoint was detected. Run the installed opencodev2 binary, or the repository CLI from its source checkout.`,
    }
  }
  return { command: P.workerCommand({ execPath: process.execPath }) }
}

/**
 * Credential hygiene (NORME-06/07): the worker never needs the parent's secrets, so
 * its environment is an allowlist of runtime plumbing instead of `...process.env`.
 */
export function workerEnv(base: NodeJS.ProcessEnv = process.env, marker = true): Record<string, string> {
  const allowed = [
    "PATH",
    "Path",
    "SystemRoot",
    "SYSTEMROOT",
    "TEMP",
    "TMP",
    "TMPDIR",
    "HOME",
    "USERPROFILE",
    "APPDATA",
    "LOCALAPPDATA",
    "NUMBER_OF_PROCESSORS",
    "ComSpec",
    "COMSPEC",
    "PATHEXT",
    "LANG",
    "LC_ALL",
    "OPENCODE_CONFIG",
    "OPENCODE_CONFIG_DIR",
    "OPENCODE_EXPERIMENTAL",
  ]
  const env: Record<string, string> = {}
  for (const key of allowed) {
    const value = base[key]
    if (value !== undefined) env[key] = value
  }
  if (marker) env[P.WORKER_ENV] = "1"
  return env
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message
  if (error && typeof error === "object" && "message" in error && typeof (error as { message: unknown }).message === "string") {
    return (error as { message: string }).message
  }
  return String(error)
}

const emptyRun = (error: string): P.Done => ({ type: "done", ok: false, error, logs: [], calls: [] })

export async function runIsolated(input: RunIsolatedInput): Promise<IsolatedRun> {
  const resolved = input.command ? { command: input.command } : processWorkerCommand()
  if ("error" in resolved) {
    return { done: emptyRun(`WorkerError: ${resolved.error}`), durationMs: 0, attachments: [], killed: false }
  }
  const command = resolved.command
  const startedAt = Date.now()
  const attachments: NestedAttachment[] = []
  let callCount = 0
  let settled = false
  let stderrTail = ""
  // Nested tool calls run while the sandbox is alive; when the sandbox is killed
  // (timeout/abort) their in-flight prompts and I/O must be aborted too, otherwise
  // an `ask` keeps waiting with no recipient.
  const nestedAbort = new AbortController()

  return await new Promise<IsolatedRun>((resolve) => {
    let child: ReturnType<typeof spawn>
    try {
      child = spawn(command[0], command.slice(1), {
        cwd: input.cwd,
        env: workerEnv(),
        stdio: ["pipe", "pipe", "pipe"],
        windowsHide: true,
      })
    } catch (error) {
      resolve({ done: emptyRun(`WorkerError: could not start sandbox worker: ${errorMessage(error)}`), durationMs: 0, attachments: [], killed: false })
      return
    }

    // spawn() with piped stdio always yields the three streams; assert once so the
    // handlers below read as plain stream code.
    const stdin = child.stdin!
    const stdout = child.stdout!
    const stderr = child.stderr!

    const cleanup = () => {
      nestedAbort.abort()
      clearTimeout(watchdog)
      input.signal.removeEventListener("abort", onAbort)
      if (child.exitCode === null) {
        try {
          child.kill("SIGKILL")
        } catch (error) {
          log.debug("worker kill failed", { error: errorMessage(error) })
        }
      }
    }

    const finish = (done: P.Done, killed: boolean) => {
      if (settled) return
      settled = true
      cleanup()
      resolve({ done, durationMs: Date.now() - startedAt, attachments, killed })
    }

    const onAbort = () => finish(emptyRun("AbortError: run_code was cancelled"), true)

    // Backstop: the child also bounds itself, but user code can starve its event
    // loop (`while(true){await null}`), so only the parent can enforce the budget.
    const watchdog = setTimeout(() => {
      finish(emptyRun(`TimeoutError: execution exceeded ${input.limits.timeoutMs} ms (sandbox killed)`), true)
    }, input.limits.timeoutMs + KILL_GRACE_MS)

    if (input.signal.aborted) {
      onAbort()
      return
    }
    input.signal.addEventListener("abort", onAbort, { once: true })

    const reply = (frame: P.CallReply) => {
      if (!stdin.writable) return
      try {
        stdin.write(P.encodeLine(frame))
      } catch (error) {
        log.debug("worker reply failed", { error: errorMessage(error) })
      }
    }

    const handleCall = async (message: P.CallRequest) => {
      if (settled) return
      callCount += 1
      if (callCount > input.limits.maxCalls) {
        reply({ type: "reply", seq: message.seq, ok: false, error: `Too many tool calls: the limit is ${input.limits.maxCalls} per run_code call.` })
        return
      }
      if (input.signal.aborted) {
        reply({ type: "reply", seq: message.seq, ok: false, error: "AbortError: run cancelled" })
        return
      }
      if (!input.tools.includes(message.tool)) {
        reply({ type: "reply", seq: message.seq, ok: false, error: `Unknown tool "${message.tool}". Use tools.list() to see the reachable tools.` })
        return
      }
      try {
        const result = await input.call(message.tool, message.args, nestedAbort.signal)
        if (result.attachments?.length) attachments.push(...result.attachments)
        reply({ type: "reply", seq: message.seq, ok: true, output: result.output })
      } catch (error) {
        reply({ type: "reply", seq: message.seq, ok: false, error: `${message.tool}: ${errorMessage(error)}` })
      }
    }

    const decoder = new StringDecoder("utf8")
    let buffer = ""
    stdout.on("data", (chunk: Buffer) => {
      buffer += decoder.write(chunk)
      let index = buffer.indexOf("\n")
      while (index >= 0) {
        const line = buffer.slice(0, index)
        buffer = buffer.slice(index + 1)
        index = buffer.indexOf("\n")
        if (!line.trim()) continue
        const message = P.decodeLine(line)
        if (P.isCallRequest(message)) void handleCall(message)
        else if (P.isDone(message)) finish(message, false)
      }
    })
    stderr.on("data", (chunk: Buffer) => {
      stderrTail = (stderrTail + chunk.toString()).slice(-2_000)
      log.debug("run_code worker stderr", { chunk: chunk.toString().slice(0, 500) })
    })
    stdin.on("error", () => undefined)
    child.on("error", (error) => {
      finish(emptyRun(`WorkerError: sandbox worker failed: ${errorMessage(error)}`), false)
    })
    child.on("exit", (code, signal) => {
      if (input.signal.aborted) return onAbort()
      finish(
        emptyRun(
          `WorkerError: sandbox exited before completing (code ${code ?? "null"}${signal ? `, signal ${signal}` : ""})${
            stderrTail ? `: ${stderrTail.trim().slice(-500)}` : ""
          }`,
        ),
        false,
      )
    })

    try {
      stdin.write(
        P.encodeLine({ type: "run", code: input.code, tools: input.tools, limits: input.limits } satisfies P.RunRequest),
      )
    } catch (error) {
      finish(emptyRun(`WorkerError: could not send the program to the sandbox: ${errorMessage(error)}`), false)
    }
  })
}
