import { describe, expect, test } from "bun:test"

const { readV1Plugin } = await import("../../src/plugin/shared")

describe("readV1Plugin", () => {
  test("accepts a server() factory", () => {
    const value = { server: () => ({}) }
    expect(readV1Plugin({ default: value }, "spec", "server")).toBe(value)
  })

  test("accepts a tui() factory for the tui kind", () => {
    const value = { tui: () => ({}) }
    expect(readV1Plugin({ default: value }, "spec", "tui")).toBe(value)
  })

  test("rejects a module that exports both server() and tui()", () => {
    expect(() => readV1Plugin({ default: { server: () => ({}), tui: () => ({}) } }, "spec", "server")).toThrow(
      /either server\(\) or tui\(\)/,
    )
  })

  test("names the upstream define({ id, setup }) API instead of a malformed plugin", () => {
    const mod = { default: { id: "griffinmartin.claude-auth", setup: async () => {} } }
    expect(() => readV1Plugin(mod, "opencode-claude-auth@3.0.0", "server")).toThrow(
      /uses the upstream @opencode\/plugin API/,
    )
  })

  test("names the same mismatch for the { id, effect } shape", () => {
    const mod = { default: { id: "some.plugin", effect: () => {} } }
    expect(() => readV1Plugin(mod, "some-plugin@2", "server")).toThrow(/uses the upstream @opencode\/plugin API/)
  })

  test("keeps the plain malformed-default message when no factory is exported", () => {
    expect(() => readV1Plugin({ default: {} }, "spec", "server")).toThrow(/must default export an object with server\(\)/)
  })

  test("detect mode ignores a default without id, server or tui", () => {
    expect(readV1Plugin({ default: { hello: 1 } }, "spec", "server", "detect")).toBeUndefined()
  })
})
