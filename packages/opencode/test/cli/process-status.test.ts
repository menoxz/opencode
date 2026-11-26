import { describe, expect, test } from "bun:test"
import { ProcessStatus } from "../../src/cli/process-status"
import { DevSource } from "../../src/dev/source"

const NOW = 1_800_000_000_000

describe("cli.process-status — classement", () => {
  test("une réponse /global/health prouve un serveur qui sert", () => {
    const row = ProcessStatus.classifyServer(
      {
        port: 4096,
        health: { healthy: true, version: "2.4.75" },
        holder: { pid: 16412, image: "opencodev2.exe" },
      },
      NOW,
    )
    expect(row.state).toBe("served")
    expect(row.channel).toBe("installed")
    expect(row.version).toBe("2.4.75")
    expect(row.pid).toBe(16412)
    expect(row.image).toBe("opencodev2.exe")
  })

  test("version « local » = canal source", () => {
    const row = ProcessStatus.classifyServer(
      { port: 4097, health: { healthy: true, version: "local" }, holder: { pid: 18336, image: "bun.exe" } },
      NOW,
    )
    expect(row.channel).toBe("source")
    expect(ProcessStatus.channelOfVersion(undefined)).toBeUndefined()
    expect(ProcessStatus.channelOfVersion("2.4.75")).toBe("installed")
  })

  test("un verrou vivant sans écouteur = boot en cours", () => {
    const row = ProcessStatus.classifyServer(
      { port: 4096, lock: { pid: 14348, at: NOW - 2_000, stale: false } },
      NOW,
    )
    expect(row.state).toBe("booting")
    expect(row.pid).toBe(14348)
    expect(row.lock).toEqual({ pid: 14348, ageMs: 2_000, stale: false })
  })

  test("un verrou plus vieux que le TTL est périmé même si son PID vit", () => {
    // `lock.stale` est fourni faux par l'appelant : le classement revérifie le TTL (60 s).
    const row = ProcessStatus.classifyServer(
      { port: 4096, lock: { pid: 14348, at: NOW - 61_000, stale: false } },
      NOW,
    )
    expect(row.state).toBe("free")
    expect(row.lock?.stale).toBe(true)
  })

  test("un port tenu par notre image sans réponse = boot, pas étranger", () => {
    const row = ProcessStatus.classifyServer({ port: 4097, holder: { pid: 7, image: "bun" } }, NOW)
    expect(row.state).toBe("booting")
  })

  test("un programme étranger est nommé, jamais classé opencodev2", () => {
    const row = ProcessStatus.classifyServer({ port: 4096, holder: { pid: 9, image: "chrome.exe" } }, NOW)
    expect(row.state).toBe("foreign")
    expect(row.image).toBe("chrome.exe")
  })

  test("un port libre sans verrou", () => {
    expect(ProcessStatus.classifyServer({ port: 4100 }, NOW).state).toBe("free")
  })

  test("une santé non saine ne vaut pas serveur qui sert", () => {
    const row = ProcessStatus.classifyServer(
      { port: 4096, health: { healthy: false, version: "2.4.75" } },
      NOW,
    )
    expect(row.state).toBe("free")
  })
})

describe("cli.process-status — ports", () => {
  test("les deux canaux sont interrogés par défaut, sans doublon", () => {
    expect(ProcessStatus.candidatePorts({ explicit: [DevSource.DEFAULT_PORT] })).toEqual([
      DevSource.DEFAULT_PORT,
      DevSource.DEV_PORT,
    ])
  })

  test("l'URL d'environnement apporte son port, une URL invalide est ignorée", () => {
    expect(ProcessStatus.candidatePorts({ envUrl: "http://127.0.0.1:4111", defaults: [] })).toEqual([4111])
    expect(ProcessStatus.candidatePorts({ envUrl: "pas une url", defaults: [] })).toEqual([])
  })

  test("les ports hors bornes sont écartés, jamais corrigés", () => {
    expect(ProcessStatus.candidatePorts({ explicit: [0, 70000, -1, 12], defaults: [] })).toEqual([12])
  })

  test("les verrous découverts donnent des ports, les autres fichiers non", () => {
    expect(
      ProcessStatus.lockPorts([
        "server.4096.spawn.lock",
        "server.4111.spawn.lock",
        "daemon.pid",
        "server.abc.spawn.lock",
        "server.70000.spawn.lock",
      ]),
    ).toEqual([4096, 4111])
  })
})

describe("cli.process-status — rendu", () => {
  const rows: ProcessStatus.ServerRow[] = [
    { port: 4096, state: "served", channel: "installed", version: "2.4.75", pid: 16412, image: "opencodev2.exe" },
    { port: 4097, state: "served", channel: "source", version: "local", pid: 18336, image: "bun" },
    { port: 4100, state: "free" },
  ]

  test("la table porte les cellules attendues, dans l'ordre", () => {
    const lines = ProcessStatus.renderServers(rows, { pid: 19432, running: false }).split("\n")
    const cells = (line: string) => line.trim().split(/\s{2,}/)
    expect(cells(lines[0])).toEqual(["PORT", "STATE", "CHANNEL", "VERSION", "PID", "PROCESS", "LOCK"])
    expect(cells(lines[1])).toEqual(["4096", "served", "installed", "2.4.75", "16412", "opencodev2.exe", "-"])
    expect(cells(lines[2])).toEqual(["4097", "served", "source", "local", "18336", "bun", "-"])
    expect(cells(lines[3])).toEqual(["4100", "free", "-", "-", "-", "-", "-"])
    expect(lines.at(-1)).toContain("daemon")
    expect(lines.at(-1)).toContain("stopped")
    expect(lines.at(-1)).toContain("19432")
  })

  test("un verrou périmé est lisible dans la colonne LOCK", () => {
    const text = ProcessStatus.renderServers(
      [{ port: 4096, state: "free", lock: { pid: 14348, ageMs: 10_000, stale: true } }],
      { pid: null, running: false },
    )
    expect(text).toContain("14348 (stale)")
    expect(text).toContain("no pid file")
  })

  test("la charge JSON ne porte aucun champ undefined", () => {
    const payload = ProcessStatus.statusPayload(rows, { pid: 1, running: true }, NOW)
    const round = JSON.parse(JSON.stringify(payload))
    expect(round.generatedAt).toBe(new Date(NOW).toISOString())
    expect(round.servers[2]).toEqual({ port: 4100, state: "free" })
    expect(round.daemon).toEqual({ pid: 1, running: true })
  })
})

