import { afterEach, describe, expect, test, vi } from "vitest"
import { deleteSession } from "./session"

/**
 * `deleteSession` est **idempotente** : c'est le seul point qui compte ici.
 *
 * Défaut relevé le 2026-11-11 sur la page réelle : « dès que je supprime une session j'ai cette erreur
 * — Could not delete — HTTP 404 on DELETE /session/… », alors que la session avait bel et bien été
 * supprimée. La ligne cliquée était fantôme (session déjà supprimée ailleurs), et le `404` disait
 * exactement le résultat voulu. Ces deux tests fixent la frontière : `404` = succès, tout le reste
 * reste une erreur visible.
 */

/** Réponse factice : `Response` n'existe pas de façon fiable sous jsdom. */
function reply(status: number): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => "application/json" },
    json: async () => ({}),
  } as unknown as Response
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe("deleteSession", () => {
  test("une session déjà absente (404) vaut suppression réussie", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply(404)))

    await expect(deleteSession("ses_inconnue")).resolves.toBeUndefined()
  })

  test("une panne serveur (500) reste une erreur", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply(500)))

    await expect(deleteSession("ses_vivante")).rejects.toThrow(/HTTP 500/)
  })
})
