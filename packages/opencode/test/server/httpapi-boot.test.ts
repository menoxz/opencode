import { describe, expect } from "bun:test"
import { Effect, Layer } from "effect"
import { Server } from "../../src/server/server"
import { resetDatabase } from "../fixture/db"
import { testEffect } from "../lib/effect"

/**
 * Garde de regression : le serveur complet doit se construire sans doublon « methode + chemin ».
 * Mesure du 2026-12-02 : deux endpoints POST /session/:id/message (session.prompt et messaging.send)
 * faisaient echouer CHAQUE demarrage du canal source (`Method 'POST' already declared`), sans test
 * pour le voir. Ce test construit le vrai arbre de routes et sert une requete.
 */
const it = testEffect(
  Layer.effectDiscard(
    Effect.gen(function* () {
      yield* Effect.promise(() => resetDatabase())
      yield* Effect.addFinalizer(() => Effect.promise(() => resetDatabase()))
    }),
  ),
)

describe("HttpApi boot", () => {
  it.live("construit tout l'arbre de routes et repond sans doublon", () =>
    Effect.gen(function* () {
      const listener = yield* Effect.acquireRelease(
        Effect.promise(() => Server.listen({ hostname: "127.0.0.1", port: 0 })),
        (server) => Effect.promise(() => server.stop(true)),
      )
      const response = yield* Effect.promise(() => fetch(new URL("/global/health", listener.url)))
      expect(response.status).toBe(200)
      const body = (yield* Effect.promise(() => response.json())) as { healthy?: boolean }
      expect(body.healthy).toBe(true)
    }),
  )
})
