import { describe, expect, test } from "bun:test"
import { exitLine, humanUptime } from "../../src/cli/serve-lifecycle"

describe("serve lifecycle", () => {
  test("un signal est nomme, avec l'uptime", () => {
    const line = exitLine({ startedAt: 1_000, now: 3_601_000, port: 4096, signal: "SIGTERM" })
    expect(line.cause).toBe("signal")
    expect(line.signal).toBe("SIGTERM")
    expect(line.uptimeHuman).toBe("1h00m")
    expect(line.code).toBe("unknown")
  })

  test("une sortie sans signal garde le code", () => {
    const line = exitLine({ startedAt: 0, now: 5_000, port: 4096, code: 1 })
    expect(line.cause).toBe("exit-code")
    expect(line.code).toBe(1)
    expect(line.uptimeHuman).toBe("5s")
  })

  test("sans signal ni code, la cause reste inconnue", () => {
    const line = exitLine({ startedAt: 0, now: 90_000, port: 4096 })
    expect(line.cause).toBe("unknown")
    expect(line.uptimeHuman).toBe("1m30s")
  })

  test("l'uptime ne devient jamais negatif", () => {
    expect(humanUptime(-5_000)).toBe("0s")
  })
})
