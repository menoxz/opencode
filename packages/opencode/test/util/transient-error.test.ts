import { describe, expect, test } from "bun:test"
import { isTransientError, retryTransient } from "../../src/util/transient-error"

describe("transient transport errors", () => {
  test("recognises Bun's local connection-refused wording", () => {
    // Forme exacte mesurée le 2026-11-26 quand la TUI perd son serveur détaché.
    expect(isTransientError(new Error("Unable to connect. Is the computer able to access the url?"))).toBe(true)
    expect(isTransientError(new Error("fetch failed"))).toBe(true)
    expect(isTransientError(new Error("permission denied"))).toBe(false)
  })
})

describe("retryTransient", () => {
  test("replays a transient failure and returns the eventual value", async () => {
    let calls = 0
    const value = await retryTransient(
      async () => {
        calls++
        if (calls < 3) throw new Error("Unable to connect. Is the computer able to access the url?")
        return "ok"
      },
      { attempts: 3, baseDelayMs: 1 },
    )
    expect(value).toBe("ok")
    expect(calls).toBe(3)
  })

  test("does not replay a non-transient failure", async () => {
    let calls = 0
    await expect(
      retryTransient(
        async () => {
          calls++
          throw new Error("400 Bad Request")
        },
        { attempts: 3, baseDelayMs: 1 },
      ),
    ).rejects.toThrow("400 Bad Request")
    expect(calls).toBe(1)
  })

  test("returns the last failure after exhausting the attempts", async () => {
    let calls = 0
    await expect(
      retryTransient(
        async () => {
          calls++
          throw new Error("fetch failed")
        },
        { attempts: 2, baseDelayMs: 1 },
      ),
    ).rejects.toThrow("fetch failed")
    expect(calls).toBe(2)
  })
})
