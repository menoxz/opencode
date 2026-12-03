import { describe, expect, test } from "bun:test"
import { decideStop, decodeRecord, encodeRecord, type ServiceRecord } from "../../src/service/service"
import { ensure, pollDelay, start, stop, type Deps, type ServiceStatus } from "../../src/service/manager"

const record: ServiceRecord = { pid: 4242, port: 4096, url: "http://127.0.0.1:4096", startedAt: 1, version: "2.4.78" }

function fake(overrides: Partial<Deps> & { spawned?: () => boolean } = {}) {
  let written: ServiceRecord | undefined
  let cleared = false
  let released = false
  const killed: { pid: number; signal: string }[] = []
  const logged: string[] = []
  let alive = true
  const deps: Deps = {
    health: async () => "2.4.78",
    holders: async () => [],
    spawn: () => 4242,
    sleep: async () => {},
    now: () => 0,
    lock: () => ({ acquired: true, release: () => (released = true) }),
    readRecord: () => undefined,
    writeRecord: (r) => (written = r),
    clearRecord: () => (cleared = true),
    kill: (pid, signal) => killed.push({ pid, signal }),
    alive: () => alive,
    logPath: () => "/tmp/service.log",
    log: (line) => logged.push(line),
    ...overrides,
  }
  return {
    deps,
    killed,
    logged,
    get written() {
      return written
    },
    get cleared() {
      return cleared
    },
    get released() {
      return released
    },
    setAlive: (value: boolean) => (alive = value),
  }
}

describe("service record", () => {
  test("serialise et relit un etat valide", () => {
    expect(decodeRecord(encodeRecord(record))).toEqual(record)
  })

  test("refuse tout etat illisible ou incomplet", () => {
    expect(decodeRecord("not json")).toBeUndefined()
    expect(decodeRecord(JSON.stringify({ ...record, pid: 0 }))).toBeUndefined()
    expect(decodeRecord(JSON.stringify({ ...record, port: -1 }))).toBeUndefined()
    expect(decodeRecord(JSON.stringify({ ...record, url: "" }))).toBeUndefined()
    expect(decodeRecord(JSON.stringify({ ...record, startedAt: "yesterday" }))).toBeUndefined()
  })
})

describe("service.stop decisions", () => {
  const own = (image: string | undefined) => image === "opencodev2.exe"

  test("rien n'ecoute : rien a arreter", () => {
    expect(decideStop({ record, own })).toEqual({ kind: "not-running" })
  })

  test("un programme etranger est nomme, jamais arrete", () => {
    const plan = decideStop({ record, holder: { pid: 9, image: "chrome.exe" }, own })
    expect(plan.kind).toBe("refuse")
    if (plan.kind !== "refuse") return
    expect(plan.reason).toContain("chrome.exe")
    expect(plan.reason).toContain("9")
  })

  test("un serveur non possede est refuse : l'utilisateur garde la main", () => {
    const plan = decideStop({ holder: { pid: 9, image: "opencodev2.exe" }, own })
    expect(plan.kind).toBe("refuse")
    if (plan.kind !== "refuse") return
    expect(plan.reason).toContain("not started by")
  })

  test("un etat incoherent (pid different du titulaire) est refuse", () => {
    const plan = decideStop({ record, holder: { pid: 7, image: "opencodev2.exe" }, own })
    expect(plan.kind).toBe("refuse")
  })

  test("seul un pid possede et coherent est arrete", () => {
    expect(decideStop({ record, holder: { pid: 4242, image: "opencodev2.exe" }, own })).toEqual({
      kind: "stop",
      pid: 4242,
    })
  })
})

describe("service.ensure", () => {
  test("un serveur qui repond est attache sans spawn", async () => {
    const f = fake({ holders: async () => [{ pid: 7, image: "opencodev2.exe" }] })
    const status = await ensure({ port: 4096, deps: f.deps })
    expect(status.state).toBe("served")
    expect(status.pid).toBe(7)
    expect(f.released).toBe(false)
    expect(f.written).toBeUndefined()
  })

  test("un port libre demarre le service, publie l'etat et libere le verrou", async () => {
    let spawned = false
    const f = fake({
      health: async () => (spawned ? "2.4.78" : undefined),
      holders: async () => (spawned ? [{ pid: 4242, image: "opencodev2.exe" }] : []),
      spawn: () => {
        spawned = true
        return 4242
      },
    })
    const status = await ensure({ port: 4096, deps: f.deps })
    expect(status.state).toBe("served")
    expect(f.written?.pid).toBe(4242)
    expect(f.written?.port).toBe(4096)
    expect(f.released).toBe(true)
  })

  test("un programme etranger sur le port est refuse et rien n'est lance", async () => {
    let spawned = false
    const f = fake({
      health: async () => undefined,
      holders: async () => [{ pid: 9, image: "chrome.exe" }],
      spawn: () => {
        spawned = true
        return 4242
      },
    })
    await expect(ensure({ port: 4096, deps: f.deps })).rejects.toThrow(/chrome\.exe/)
    expect(spawned).toBe(false)
  })
})

describe("service.stop", () => {
  test("arrete le pid possede, puis efface l'etat", async () => {
    const f = fake({
      holders: async () => [{ pid: 4242, image: "opencodev2.exe" }],
      readRecord: () => record,
      alive: () => false,
    })
    const result = await stop({ port: 4096, deps: f.deps })
    expect(result).toEqual({ kind: "stopped", pid: 4242 })
    expect(f.killed).toEqual([{ pid: 4242, signal: "SIGTERM" }])
    expect(f.cleared).toBe(true)
    // La victime ne peut pas journaliser son `TerminateProcess` sous Windows : le superviseur trace
    // au moins sa demande d'arrêt.
    expect(f.logged[0]).toContain("service stop requested: pid=4242")
  })

  test("refuse d'arreter un serveur non possede et ne tue rien", async () => {
    const f = fake({ holders: async () => [{ pid: 9, image: "opencodev2.exe" }] })
    const result = await stop({ port: 4096, deps: f.deps })
    expect(result.kind).toBe("refuse")
    expect(f.killed.length).toBe(0)
    expect(f.cleared).toBe(false)
  })
})

describe("pollDelay", () => {
  test("commence a 50 ms et plafonne a 400 ms", () => {
    expect(pollDelay(0)).toBe(50)
    expect(pollDelay(3)).toBe(200)
    expect(pollDelay(50)).toBe(400)
  })
})
