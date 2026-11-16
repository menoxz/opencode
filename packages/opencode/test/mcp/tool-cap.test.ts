import { describe, expect, test } from "bun:test"
import { TOOL_CALL_CAP_MS, toolCallCapMs } from "@/mcp/tool-cap"

describe("plafond absolu des appels d'outil MCP", () => {
  test("10 minutes par défaut", () => {
    expect(TOOL_CALL_CAP_MS).toBe(600_000)
    expect(toolCallCapMs({})).toBe(600_000)
  })

  test("l'override d'environnement est respecté", () => {
    expect(toolCallCapMs({ OPENCODE_MCP_TOOL_MAX_MS: "45000" })).toBe(45_000)
  })

  test("une valeur absente ou invalide retombe sur le défaut", () => {
    expect(toolCallCapMs({ OPENCODE_MCP_TOOL_MAX_MS: "0" })).toBe(TOOL_CALL_CAP_MS)
    expect(toolCallCapMs({ OPENCODE_MCP_TOOL_MAX_MS: "abc" })).toBe(TOOL_CALL_CAP_MS)
    expect(toolCallCapMs({ OPENCODE_MCP_TOOL_MAX_MS: "-1" })).toBe(TOOL_CALL_CAP_MS)
  })
})
