import fs from "fs"
import * as tty from "node:tty"

export const INTERACTIVE_INPUT_ERROR = "--interactive requires a controlling terminal for input"

type InteractiveStdin = {
  stdin: NodeJS.ReadStream
  cleanup?: () => void
}

function openTerminalStdin(path: string): NodeJS.ReadStream {
  return new tty.ReadStream(fs.openSync(path, "r"))
}

/**
 * Whether `run` must read a piped stdin at all.
 *
 * Reading it unconditionally (`await Bun.stdin.text()` whenever stdin was not a
 * TTY) hangs the whole process when the parent leaves the pipe open without
 * writing or closing it — which is exactly what a harness does when it spawns
 * `opencode run --headless "…"`. Measured 2026-11-02: no session, no output,
 * killed at the timeout, because the read never saw EOF.
 *
 * A piped stdin is only ever an *addition* to a message (see `resolveRunInput`),
 * so it is read only when there is no message to run. When a message is already
 * supplied, nothing is missing and the process must never wait for one.
 */
export function shouldReadPipedStdin(input: { message: string; isTTY: boolean }): boolean {
  if (input.isTTY) return false
  return input.message.trim().length === 0
}

export function resolveInteractiveStdin(
  stdin: NodeJS.ReadStream = process.stdin,
  open: (path: string) => NodeJS.ReadStream = openTerminalStdin,
  platform = process.platform,
): InteractiveStdin {
  if (stdin.isTTY) {
    return { stdin }
  }

  const file = platform === "win32" ? "CONIN$" : "/dev/tty"

  try {
    const stream = open(file)
    return {
      stdin: stream,
      cleanup: () => {
        stream.destroy()
      },
    }
  } catch (error) {
    throw new Error(INTERACTIVE_INPUT_ERROR, { cause: error })
  }
}
