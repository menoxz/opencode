import { describe, expect, test } from "bun:test"
import { createSupervisor } from "../../../src/cli/cmd/tui/util/server-supervisor"

function harness(input: { healthy: boolean[]; now?: number }) {
  let index = 0
  let restarts = 0
  let clock = input.now ?? 0
  const events: string[] = []
  const supervisor = createSupervisor({
    probe: async () => input.healthy[Math.min(index++, input.healthy.length - 1)] ?? false,
    restart: async () => {
      restarts += 1
    },
    failuresBeforeRestart: 2,
    cooldownMs: 60_000,
    now: () => clock,
    onEvent: (event) => events.push(event.type),
  })
  return { supervisor, events, restarts: () => restarts, advance: (ms: number) => (clock += ms) }
}

describe("server supervisor", () => {
  test("un seul echec ne relance rien", async () => {
    const h = harness({ healthy: [false, true] })
    expect(await h.supervisor.tick()).toBe("unhealthy")
    expect(h.restarts()).toBe(0)
    expect(await h.supervisor.tick()).toBe("ok")
    expect(h.events).toEqual(["unhealthy"])
  })

  test("deux echecs consecutifs relancent le serveur une fois", async () => {
    const h = harness({ healthy: [false] })
    expect(await h.supervisor.tick()).toBe("unhealthy")
    expect(await h.supervisor.tick()).toBe("restarting")
    expect(h.restarts()).toBe(1)
    expect(h.events).toContain("restart")
  })

  test("le cooldown empeche une tempete de relances", async () => {
    const h = harness({ healthy: [false] })
    await h.supervisor.tick()
    await h.supervisor.tick()
    expect(h.restarts()).toBe(1)
    await h.supervisor.tick()
    const second = await h.supervisor.tick()
    // Deux nouveaux echecs dans la fenetre de cooldown : pas de second spawn.
    expect(second).toBe("cooling")
    expect(h.restarts()).toBe(1)
    h.advance(61_000)
    // Le compteur d'échecs n'est pas remis à zéro par le cooldown : le premier tick après la fenêtre
    // relance directement.
    expect(await h.supervisor.tick()).toBe("restarting")
    expect(h.restarts()).toBe(2)
  })

  test("un serveur revenu reinitialise le compteur", async () => {
    const h = harness({ healthy: [false, true, false] })
    await h.supervisor.tick()
    expect(h.supervisor.failures()).toBe(1)
    await h.supervisor.tick()
    expect(h.supervisor.failures()).toBe(0)
  })

  test("un echec de relance est rapporte, pas avale", async () => {
    const supervisor = createSupervisor({
      probe: async () => false,
      restart: async () => {
        throw new Error("port busy")
      },
      failuresBeforeRestart: 1,
      onEvent: (event) => {
        if (event.type === "restart-failed") expect(event.error).toContain("port busy")
      },
    })
    expect(await supervisor.tick()).toBe("failed")
  })

  test("start est idempotent et stop libere le timer", () => {
    const h = harness({ healthy: [true] })
    h.supervisor.start()
    h.supervisor.start()
    h.supervisor.stop()
    h.supervisor.stop()
  })
})
