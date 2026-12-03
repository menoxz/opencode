import { describe, expect, test } from "bun:test"
import { AGENT_MESSAGING_GUIDANCE } from "../../src/session/agent-messaging-guidance"

describe("agent messaging guidance", () => {
  test("nomme le groupe, sa creation et la lecture de la boite", () => {
    expect(AGENT_MESSAGING_GUIDANCE).toContain("group_create")
    expect(AGENT_MESSAGING_GUIDANCE).toContain("grp_id")
    expect(AGENT_MESSAGING_GUIDANCE).toContain("message_read")
    expect(AGENT_MESSAGING_GUIDANCE).toContain("except you")
  })

  test("tient en un bloc stable, sans date ni etat variable", () => {
    expect(AGENT_MESSAGING_GUIDANCE).not.toMatch(/\d{4}-\d{2}-\d{2}/)
    expect(AGENT_MESSAGING_GUIDANCE.split("\n").length).toBeLessThanOrEqual(4)
  })
})
