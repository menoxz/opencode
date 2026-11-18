import { describe, expect, test } from "bun:test"
import { classify, createDispatcher, type Kind } from "../../src/hotreload/dispatch"

function harness(overrides: { debounceMs?: number; cooldownMs?: number } = {}) {
  let time = 1_000
  const timers: Array<{ fn: () => void; at: number }> = []
  const logs: string[] = []
  const dispatcher = createDispatcher({
    debounceMs: overrides.debounceMs ?? 0,
    cooldownMs: overrides.cooldownMs ?? 1_000,
    now: () => time,
    setTimeout: (fn, ms) => {
      timers.push({ fn, at: time + ms })
      return timers.length
    },
    clearTimeout: () => {},
    log: (event) => logs.push(`${event.level}:${event.message}`),
  })
  const advance = (ms: number) => {
    time += ms
    for (const timer of timers.splice(0)) if (timer.at <= time) timer.fn()
  }
  return { dispatcher, advance, logs, setTime: (value: number) => (time = value) }
}

describe("hotreload.dispatch", () => {
  test("chaque chemin va à son artefact", () => {
    expect(classify("C:\\x\\.config\\opencodev2\\skills\\foo\\SKILL.md")).toBe("skill")
    expect(classify("/home/u/.config/opencodev2/agent/build.md")).toBe("agent")
    expect(classify("/repo/plugin/audit.ts")).toBe("plugin")
    expect(classify("/repo/AGENTS.md")).toBe("instruction")
    expect(classify("/repo/opencode.jsonc")).toBe("config")
    expect(classify("/repo/src/index.ts")).toBeUndefined()
    expect(classify("/repo/README.md")).toBeUndefined()
  })

  test("un abonné ne reçoit que son type", () => {
    const { dispatcher, advance } = harness()
    const received: Kind[] = []
    dispatcher.subscribe("skill", (change) => received.push(change.kind))
    dispatcher.subscribe("config", (change) => received.push(change.kind))
    dispatcher.notify("C:\\skills\\a\\SKILL.md")
    advance(10)
    expect(received).toEqual(["skill"])
  })

  test("une rafale sur le même chemin ne produit qu'un envoi", () => {
    const { dispatcher, advance } = harness({ debounceMs: 300 })
    let calls = 0
    dispatcher.subscribe("skill", () => calls++)
    dispatcher.notify("C:\\skills\\a\\SKILL.md")
    dispatcher.notify("C:\\skills\\a\\SKILL.md")
    dispatcher.notify("C:\\skills\\a\\SKILL.md")
    advance(400)
    expect(calls).toBe(1)
  })

  test("le cooldown étouffe un rechargement qui se re-déclenche", () => {
    // Cas mesuré le 2026-10-23 : recharger ré-arme un watcher qui ré-émet l'événement.
    const { dispatcher, advance } = harness({ debounceMs: 0, cooldownMs: 1_000 })
    let calls = 0
    dispatcher.subscribe("skill", () => calls++)
    dispatcher.notify("C:\\skills\\a\\SKILL.md")
    advance(10)
    dispatcher.notify("C:\\skills\\a\\SKILL.md")
    advance(10)
    expect(calls).toBe(1)
    // Après la fenêtre, un vrai changement passe de nouveau.
    advance(2_000)
    dispatcher.notify("C:\\skills\\a\\SKILL.md")
    advance(10)
    expect(calls).toBe(2)
  })

  test("deux chemins différents dans la même rafale font un seul lot", () => {
    const { dispatcher, advance, logs } = harness({ debounceMs: 300 })
    const seen: string[] = []
    dispatcher.subscribe("skill", (change) => seen.push(change.path))
    dispatcher.notify("C:\\skills\\a\\SKILL.md")
    dispatcher.notify("C:\\skills\\b\\SKILL.md")
    advance(400)
    expect(seen).toHaveLength(2)
    expect(logs).toContain("info:hot-reload batch")
  })

  test("un abonné qui lève n'empêche pas les autres", () => {
    const { dispatcher, advance } = harness()
    let survived = 0
    dispatcher.subscribe("config", () => {
      throw new Error("boom")
    })
    dispatcher.subscribe("config", () => survived++)
    dispatcher.notify("C:\\repo\\opencode.json")
    advance(10)
    expect(survived).toBe(1)
  })

  test("un chemin hors harnais est ignoré silencieusement", () => {
    const { dispatcher, advance } = harness()
    let calls = 0
    dispatcher.subscribe("config", () => calls++)
    dispatcher.notify("C:\\repo\\src\\session.ts")
    advance(10)
    expect(calls).toBe(0)
  })

  test("désabonner retire l'abonné de l'inventaire", () => {
    const { dispatcher } = harness()
    const off = dispatcher.subscribe("agent", () => {})
    expect(dispatcher.subscribers().agent).toBe(1)
    off()
    expect(dispatcher.subscribers().agent).toBe(0)
  })

  test("flush envoie sans attendre", () => {
    const { dispatcher } = harness({ debounceMs: 5_000 })
    let calls = 0
    dispatcher.subscribe("instruction", () => calls++)
    dispatcher.notify("/repo/AGENTS.md")
    dispatcher.flush()
    expect(calls).toBe(1)
  })
})
