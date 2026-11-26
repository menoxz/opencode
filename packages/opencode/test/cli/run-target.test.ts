import { afterEach, describe, expect, test } from "bun:test"
import {
  NO_AUTO_ATTACH_ENV,
  probeLocalServer,
  resetProbeCache,
  resolveRunTarget,
} from "../../src/cli/run-target"

const LOCAL = "http://127.0.0.1:4096"

describe("cli.run-target — décision", () => {
  test("--attach explicite gagne, même sans serveur joignable", () => {
    expect(resolveRunTarget({ attach: "http://remote:5000", localURL: LOCAL, reachable: false, env: {} })).toEqual({
      kind: "attach",
      url: "http://remote:5000",
    })
  })

  test("un --attach vide n'est pas une cible", () => {
    expect(resolveRunTarget({ attach: "   ", localURL: LOCAL, reachable: true, env: {} })).toEqual({
      kind: "attach",
      url: LOCAL,
    })
  })

  test("--no-attach (attach === false) force le mode embarqué, même si le serveur répond", () => {
    expect(resolveRunTarget({ attach: false, localURL: LOCAL, reachable: true, env: {} })).toEqual({ kind: "local" })
  })

  test("OPENCODE_NO_AUTO_ATTACH=1 force le mode embarqué", () => {
    expect(
      resolveRunTarget({ localURL: LOCAL, reachable: true, env: { [NO_AUTO_ATTACH_ENV]: "1" } }),
    ).toEqual({ kind: "local" })
    expect(
      resolveRunTarget({ localURL: LOCAL, reachable: true, env: { [NO_AUTO_ATTACH_ENV]: "TRUE" } }),
    ).toEqual({ kind: "local" })
    expect(
      resolveRunTarget({ localURL: LOCAL, reachable: true, env: { [NO_AUTO_ATTACH_ENV]: "0" } }),
    ).toEqual({ kind: "attach", url: LOCAL })
  })

  test("serveur local qui répond = attache ; muet = repli embarqué", () => {
    expect(resolveRunTarget({ localURL: LOCAL, reachable: true, env: {} })).toEqual({ kind: "attach", url: LOCAL })
    expect(resolveRunTarget({ localURL: LOCAL, reachable: false, env: {} })).toEqual({ kind: "local" })
  })

  test("l'URL locale est normalisée (barre finale)", () => {
    expect(resolveRunTarget({ localURL: `${LOCAL}/`, reachable: true, env: {} })).toEqual({
      kind: "attach",
      url: LOCAL,
    })
  })
})

describe("cli.run-target — sonde", () => {
  afterEach(() => resetProbeCache())

  test("un serveur qui répond rend vrai, puis la réponse est mémoïsée", async () => {
    const server = Bun.serve({ port: 0, fetch: () => Response.json({ healthy: true, version: "test" }) })
    const url = `http://127.0.0.1:${server.port}`
    try {
      expect(await probeLocalServer(url, 1_000)).toBe(true)
    } finally {
      await server.stop(true)
    }
    // Mémoïsée : la même invocation ne re-sonde pas (c'est ce qui garantit une décision unique).
    expect(await probeLocalServer(url, 1_000)).toBe(true)
  })

  test("un port muet rend faux, sans exception", async () => {
    // Port 1 est réservé et fermé : la connexion est refusée, pas suspendue.
    expect(await probeLocalServer("http://127.0.0.1:1", 300)).toBe(false)
  })
})

