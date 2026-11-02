import { describe, expect, test } from "bun:test"
import { Readable } from "node:stream"
import { INTERACTIVE_INPUT_ERROR, resolveInteractiveStdin, shouldReadPipedStdin } from "@/cli/cmd/run/runtime.stdin"

function stream(isTTY: boolean) {
  return Object.assign(new Readable({ read() {} }), { isTTY }) as NodeJS.ReadStream
}

describe("run interactive stdin", () => {
  test("reuses stdin when it is already a tty", () => {
    const stdin = stream(true)
    const seen: string[] = []
    const result = resolveInteractiveStdin(
      stdin,
      (path) => {
        seen.push(path)
        return stream(true)
      },
      "linux",
    )

    expect(result.stdin).toBe(stdin)
    expect(result.cleanup).toBeUndefined()
    expect(seen).toEqual([])
  })

  test("opens the controlling terminal when stdin is piped", () => {
    const tty = stream(true)
    const seen: string[] = []
    const result = resolveInteractiveStdin(
      stream(false),
      (path) => {
        seen.push(path)
        return tty
      },
      "linux",
    )

    expect(result.stdin).toBe(tty)
    expect(seen).toEqual(["/dev/tty"])

    result.cleanup?.()
    expect(tty.destroyed).toBe(true)
  })

  test("uses CONIN$ on windows", () => {
    const seen: string[] = []
    resolveInteractiveStdin(
      stream(false),
      (path) => {
        seen.push(path)
        return stream(true)
      },
      "win32",
    )

    expect(seen).toEqual(["CONIN$"])
  })

  test("throws a clear error when no controlling terminal is available", () => {
    expect(() =>
      resolveInteractiveStdin(
        stream(false),
        () => {
          throw new Error("open failed")
        },
        "linux",
      ),
    ).toThrow(INTERACTIVE_INPUT_ERROR)
  })
})

describe("run piped stdin is read only when it is the only input", () => {
  // The unbounded read (`await Bun.stdin.text()` whenever stdin was not a TTY)
  // hung `run --headless "…"` forever when the parent left the pipe open without
  // closing it: no session was ever created, no result emitted, killed by timeout.
  test("skips the read when a message was already supplied", () => {
    expect(shouldReadPipedStdin({ message: "do the thing", isTTY: false })).toBe(false)
  })

  test("reads when no message was supplied and stdin is piped", () => {
    expect(shouldReadPipedStdin({ message: "", isTTY: false })).toBe(true)
  })

  test("never reads an interactive terminal", () => {
    expect(shouldReadPipedStdin({ message: "", isTTY: true })).toBe(false)
  })

  test("treats a whitespace-only message as no message", () => {
    expect(shouldReadPipedStdin({ message: "   \n\t ", isTTY: false })).toBe(true)
  })
})
