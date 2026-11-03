import { beforeEach, describe, expect, test, vi } from "vitest"
import { deleteSession } from "../transport/session"
import { destroySessions } from "./archive"

/**
 * La purge des sessions d'un dossier archivé — le seul geste **irréversible** de l'écran d'archive.
 *
 * Le transport est remplacé : ce qui se vérifie ici n'est pas l'HTTP, c'est la **boucle** — l'ordre,
 * la séquence (jamais deux écritures en vol), le compte rendu à chaque pas, et le fait qu'un échec
 * n'emporte pas les suppressions suivantes.
 *
 * Le geste réel (`DELETE /session/{id}` sur le serveur de l'utilisateur) n'est **pas** exécuté par les
 * tests : une suppression ne se rejoue pas.
 */

vi.mock("../transport/session", () => ({ deleteSession: vi.fn() }))

const mocked = vi.mocked(deleteSession)

beforeEach(() => {
  mocked.mockReset()
  mocked.mockResolvedValue(undefined)
})

describe("destroySessions", () => {
  test("supprime dans l'ordre, une écriture à la fois, et compte à chaque pas", async () => {
    let inflight = 0
    let peak = 0
    const order: string[] = []
    const progress: string[] = []

    mocked.mockImplementation(async (id: string) => {
      order.push(id)
      inflight += 1
      peak = Math.max(peak, inflight)
      await Promise.resolve()
      inflight -= 1
    })

    const report = await destroySessions(["a", "b", "c"], {
      onProgress: (done, total) => progress.push(`${done}/${total}`),
    })

    expect(order).toEqual(["a", "b", "c"])
    expect(peak).toBe(1)
    expect(progress).toEqual(["1/3", "2/3", "3/3"])
    expect(report).toEqual({ deleted: 3, failed: 0, error: undefined })
  })

  test("un échec n'arrête pas la boucle et laisse son message", async () => {
    mocked.mockImplementation(async (id: string) => {
      if (id === "b") throw new Error("HTTP 404 on DELETE /session/b")
    })

    const report = await destroySessions(["a", "b", "c"])

    expect(mocked).toHaveBeenCalledTimes(3)
    expect(report.deleted).toBe(2)
    expect(report.failed).toBe(1)
    expect(report.error).toContain("404")
  })

  test("aucune session : aucun appel, et un rapport vide plutôt qu'un mensonge", async () => {
    const report = await destroySessions([])
    expect(mocked).not.toHaveBeenCalled()
    expect(report).toEqual({ deleted: 0, failed: 0, error: undefined })
  })
})
