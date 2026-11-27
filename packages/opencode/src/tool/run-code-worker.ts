/**
 * Code mode — isolated worker (NORME-06/07/08/09/10/15).
 *
 * This file runs in its own process, launched by `workerCommand` with WORKER_FLAG.
 * It owns the JS sandbox: a `node:vm` context with code generation disabled, whose
 * only capabilities are the bridged tools, `console`, `tools.list()` and the
 * ECMAScript intrinsics of its own realm. No host object with a host prototype is
 * ever handed to sandbox code: tool ids and results cross as primitives, and the
 * bridge is captured by a bootstrap closure then deleted from the global object.
 *
 * `node:vm` is documented as *not* a security mechanism (NORME-07, source N1); the
 * real boundary is the process (NORME-06, N2): the parent kills this process on
 * timeout/abort, and the parent's own event loop can never be blocked by user code.
 */
import vm from "node:vm"
import { StringDecoder } from "node:string_decoder"
import { inspect } from "node:util"
import {
  classifyError,
  decodeLine,
  encodeLine,
  serializeValue,
  type CallLog,
  type CallReply,
  type Done,
  isCallReply,
  isRunRequest,
  type RunRequest,
} from "./run-code-protocol"

export type BridgeReply = { ok: true; output: string } | { ok: false; error: string }

/** Capability view the sandbox sees; the parent implements `callRaw` over stdio. */
export type Bridge = {
  ids: string[]
  callRaw: (id: string, args: unknown) => Promise<BridgeReply>
  log: (level: string, values: unknown[]) => void
  /**
   * Completion channel: the sandbox runs the program and reports its outcome
   * through a closure captured at bootstrap time. The host never attaches
   * handlers to a sandbox promise — `then` would be resolved on the sandbox
   * `Promise.prototype` and hand host resolve/reject functions to user code
   * (the vm escape this module must not reopen, NORME-07).
   */
  complete: (ok: boolean, payload: unknown) => void
}

/**
 * Captured by the bootstrap closure, then unreachable from user code. Every value
 * the sandbox can name is built inside the context realm, so `.constructor`
 * chains stay blocked by `codeGeneration.strings: false`.
 */
const BOOTSTRAP = `(function (bridge) {
  "use strict";
  var PromiseCtor = Promise;
  var ArrayCtor = Array;
  var ErrorCtor = Error;
  var ids = [];
  for (var i = 0; i < bridge.ids.length; i++) ids[i] = "" + bridge.ids[i];
  var tools = Object.create(null);
  for (var j = 0; j < ids.length; j++) {
    (function (id) {
      tools[id] = function () {
        var args;
        if (arguments.length === 0) args = undefined;
        else if (arguments.length === 1) args = arguments[0];
        else args = ArrayCtor.prototype.slice.call(arguments);
        return new PromiseCtor(function (resolve, reject) {
          bridge.callRaw(id, args).then(
            function (reply) {
              if (reply.ok) resolve(reply.output);
              else reject(new ErrorCtor(String(reply.error)));
            },
            function () { reject(new ErrorCtor("run_code bridge failure")); }
          );
        });
      };
    })(ids[j]);
  }
  tools.list = function () { return ids.slice(); };
  var makeLogger = function (level) {
    return function () { bridge.log(level, ARRAY_SLICE.call(arguments)); };
  };
  var ARRAY_SLICE = ArrayCtor.prototype.slice;
  // V8 exposes CallSite objects to a user-supplied Error.prepareStackTrace hook;
  // those are host-realm objects whose .constructor reaches the host Function.
  // Lock the hook to "unset" so user code cannot install one (NORME-07).
  try {
    Object.defineProperty(ErrorCtor, "prepareStackTrace", {
      configurable: false,
      enumerable: false,
      get: function () { return undefined; },
      set: function () {},
    });
  } catch (error) {}
  // Default stacks name host frames (worker file, runInContext paths). That is
  // information disclosure without capability, and it is unnecessary inside the
  // sandbox; lock the limit to zero so user code cannot turn it back up.
  try {
    // Keep the default stack empty so no host frame/path is collected or exposed
    // (JSC honours a plain write 0; a frozen/accessor property falls back to its
    // default, so the property stays writable). User code that explicitly raises
    // Error.stackTraceLimit can still read installation paths out of later stacks:
    // that is information, never capability (process/fs/network stay unreachable);
    // see the "stacks" note in docs/design/code-mode.md.
    ErrorCtor.stackTraceLimit = 0
  } catch (error) {}
  // Completion channel for the wrapper below. It is deleted from the global object
  // by the wrapper before the program starts, so user code never sees it.
  globalThis.__adopt = function (ok, payload) { bridge.complete(ok, payload); };
  var consoleObj = Object.create(null);
  consoleObj.log = makeLogger("log");
  consoleObj.info = makeLogger("info");
  consoleObj.debug = makeLogger("debug");
  consoleObj.warn = makeLogger("warn");
  consoleObj.error = makeLogger("error");
  globalThis.tools = tools;
  globalThis.console = consoleObj;
  Object.freeze(tools);
  Object.freeze(consoleObj);
})(globalThis.__bridge);
delete globalThis.__bridge;`

// Host intrinsics, captured before any sandbox code exists. Calling a sandbox
// array's own `.map`/`.join` would hand a host function to sandbox-owned code —
// the escape this module must not reopen (NORME-07).
const HOST_JOIN = Array.prototype.join

function formatLogValue(value: unknown): string {
  if (typeof value === "string") return value
  try {
    // customInspect:false keeps the host `inspect` function out of a sandbox
    // Symbol.for("nodejs.util.inspect.custom") hook.
    return inspect(value, {
      depth: 4,
      breakLength: Infinity,
      maxArrayLength: 50,
      maxStringLength: 2_000,
      customInspect: false,
    })
  } catch {
    return "[uninspectable value]"
  }
}

/**
 * Incremental UTF-8 line splitter (NORME-09): decoding each pipe chunk on its own
 * corrupts a multi-byte character that straddles a chunk boundary, silently
 * altering a program or a tool result. Uses one StringDecoder for the stream.
 */
export function createLineSplitter(onLine: (line: string) => void) {
  const decoder = new StringDecoder("utf8")
  let buffer = ""
  const drain = () => {
    let index = buffer.indexOf("\n")
    while (index >= 0) {
      const line = buffer.slice(0, index)
      buffer = buffer.slice(index + 1)
      if (line.trim()) onLine(line)
      index = buffer.indexOf("\n")
    }
  }
  return {
    push(chunk: Buffer | string) {
      buffer += typeof chunk === "string" ? chunk : decoder.write(chunk)
      drain()
    },
    end() {
      buffer += decoder.end()
      if (buffer.trim()) onLine(buffer)
      buffer = ""
    },
  }
}

/** Run one `run_code` program inside the sandbox and return the done frame (NORME-09/10). */
export async function runSandbox(request: RunRequest, bridge: Bridge): Promise<Done> {
  const logs: string[] = []
  const calls: CallLog[] = []
  let logChars = 0
  let logsTruncated = false
  const pushLog = (line: string) => {
    if (logsTruncated) return
    if (logChars + line.length + 1 > request.limits.maxLogChars) {
      logs.push("… (logs truncated)")
      logsTruncated = true
      return
    }
    logChars += line.length + 1
    logs.push(line)
  }

  let seq = 0
  type Outcome = { ok: true; value: unknown } | { ok: false; error: unknown }
  let settle: ((outcome: Outcome) => void) | undefined
  const completed = new Promise<Outcome>((resolve) => {
    settle = resolve
  })
  const safeBridge: Bridge = {
    ids: [...bridge.ids],
    complete: (ok, payload) => settle?.(ok ? { ok: true, value: payload } : { ok: false, error: payload }),
    log: (level, values) => {
      const parts: string[] = []
      for (let index = 0; index < values.length; index++) parts.push(formatLogValue(values[index]))
      pushLog(`[${level}] ${HOST_JOIN.call(parts, " ")}`)
    },
    callRaw: async (id, args) => {
      seq += 1
      if (seq > request.limits.maxCalls) {
        // NORME-11: a refused call is still part of the journal.
        calls.push({ tool: id, ok: false, durationMs: 0 })
        return { ok: false, error: `Too many tool calls: the limit is ${request.limits.maxCalls} per run_code call.` }
      }
      if (!safeBridge.ids.includes(id)) {
        calls.push({ tool: id, ok: false, durationMs: 0 })
        return { ok: false, error: `Unknown tool "${id}". Use tools.list() to see the reachable tools.` }
      }
      const began = Date.now()
      const reply = await bridge.callRaw(id, args)
      calls.push({ tool: id, ok: reply.ok, durationMs: Date.now() - began })
      return reply
    },
  }

  // A plain object literal here would put HOST Object.prototype in the sandbox
  // global's prototype chain: `globalThis.constructor.constructor` then resolves
  // to the host Function and evaluates host code. A null-prototype global keeps
  // the chain inside the sandbox realm (NORME-07).
  const sandbox = Object.create(null) as Record<string, unknown>
  sandbox.__bridge = safeBridge
  const context = vm.createContext(sandbox, {
    name: "run_code",
    codeGeneration: { strings: false, wasm: false },
  })

  try {
    vm.runInContext(BOOTSTRAP, context, { timeout: 2_000, filename: "run_code.bootstrap.js" })
    // The whole adoption lives in ONE sandbox script executed in one synchronous
    // turn: capture `then` from the sandbox prototype, delete the completion
    // global, start the program, attach the adopters — all before user code can
    // patch a prototype or read a global. The host never adopts a sandbox promise
    // (`await`/`Promise.race` on it would pass host resolve/reject functions into
    // user code, NORME-07); completion arrives through the sandbox closure.
    const source = `(function () {
  "use strict";
  var adopt = globalThis.__adopt;
  try { delete globalThis.__adopt; } catch (error) {}
  var then = Promise.prototype.then;
  var settle = function (ok) { return function (payload) { adopt(ok, payload); }; };
  var program = (async () => {
${request.code}
  })();
  then.call(program, settle(true), settle(false));
})()`
    // runInContext (not a precompiled vm.Script): JSC honours the context's
    // Error.stackTraceLimit only on that path, and the limit is locked to 0 so
    // user code cannot read host frame paths out of a stack (NORME-07/09).
    vm.runInContext(source, context, { timeout: request.limits.timeoutMs, filename: "run_code.ts" })
    Reflect.deleteProperty(context, "__adopt")
    const deadline = new Promise<never>((_, reject) => {
      const timer = setTimeout(() => {
        reject(Object.assign(new Error(`execution exceeded ${request.limits.timeoutMs} ms`), { code: "ERR_SCRIPT_EXECUTION_TIMEOUT" }))
      }, request.limits.timeoutMs)
      if (typeof timer === "object" && typeof (timer as { unref?: () => void }).unref === "function") {
        ;(timer as { unref: () => void }).unref()
      }
    })
    const outcome = await Promise.race([completed, deadline])
    if (!outcome.ok) throw outcome.error
    const serialized = serializeValue(outcome.value, request.limits.maxResultChars)
    return {
      type: "done",
      ok: true,
      value: serialized.text,
      valueTruncated: serialized.truncated,
      logs,
      calls,
    }
  } catch (error) {
    return {
      type: "done",
      ok: false,
      error: classifyError(error),
      logs,
      calls,
    }
  }
}

type Pending = { resolve: (reply: CallReply) => void }

/**
 * Worker entrypoint: one run request, one done frame, then exit (NORME-15: no
 * shared state across runs). `stdin`/stdout carry protocol frames only.
 */
export async function main(input?: {
  stdin?: NodeJS.ReadableStream
  stdout?: NodeJS.WritableStream
  stderr?: NodeJS.WritableStream
}): Promise<number> {
  const stdin = input?.stdin ?? process.stdin
  const stdout = input?.stdout ?? process.stdout
  const stderr = input?.stderr ?? process.stderr
  const write = (message: unknown) => stdout.write(encodeLine(message))

  let request: RunRequest | undefined
  const pending = new Map<number, Pending>()

  const bridge: Bridge = {
    ids: [],
    log: () => {},
    // runSandbox installs its own completion channel; this outer bridge never
    // receives one because the program is executed by runSandbox.
    complete: () => undefined,
    callRaw: (id, args) => {
      const seq = ++bridgeSeq
      return new Promise<BridgeReply>((resolve) => {
        pending.set(seq, {
          resolve: (reply) => resolve(reply.ok ? { ok: true, output: reply.output ?? "" } : { ok: false, error: reply.error ?? "tool failed" }),
        })
        try {
          write({ type: "call", seq, tool: id, args })
        } catch (error) {
          pending.delete(seq)
          resolve({ ok: false, error: `arguments are not JSON-serializable: ${classifyError(error)}` })
        }
      })
    },
  }
  let bridgeSeq = 0

  const handle = async (line: string) => {
    const message = decodeLine(line)
    if (isCallReply(message)) {
      const waiter = pending.get(message.seq)
      if (!waiter) return
      pending.delete(message.seq)
      waiter.resolve(message)
      return
    }
    if (!isRunRequest(message) || request !== undefined) return
    request = message
    bridge.ids = message.tools
    const done = await runSandbox(message, bridge)
    // Flush the frame before exiting: an unflushed done frame would look like a
    // crashed worker and turn every successful run into an error.
    stdout.write(encodeLine(done), () => process.exit(0))
  }

  stdout.on?.("error", () => process.exit(1))
  stderr.on?.("error", () => undefined)

  const splitter = createLineSplitter((line) => void handle(line))
  stdin.on("error", () => process.exit(1))
  await new Promise<void>(() => {
    stdin.on("data", (chunk: Buffer | string) => splitter.push(chunk))
    // The parent closes our stdin when it dies. A run in flight then has nobody to
    // answer its bridged calls: exit instead of leaking an orphan worker.
    const finish = () => process.exit(request === undefined ? 0 : 1)
    stdin.on("end", finish)
    stdin.on("close", finish)
  })
  return 0
}

if (import.meta.main) {
  void main()
}
