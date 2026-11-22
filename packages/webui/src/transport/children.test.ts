import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { listChildSessions } from "./session"

/**
 * Le transport **réel** des sous-agents (`D-0027`) : `GET /session/:id/children`, récursivement.
 *
 * Le test ne mocke pas `listChildSessions` : il mocke `fetch` et vérifie les URL demandées, la
 * récursion et la rupture de cycle. C'est ce qui manquait — les tests d'écran mockaient la fonction
 * entière, donc une route globale non scopée serait passée inaperçue.
 */

const info = (id: string, parentID: string) => ({
  id,
  parentID,
  agent: "qa",
  title: `task ${id}`,
  time: { created: 1 },
})

const hours: Record<string, unknown[]> = {
  "/session/root/children": [info("child", "root")],
  "/session/child/children": [info("grand", "child")],
  "/session/grand/children": [],
}

let fetchMock: ReturnType<typeof vi.fn>

beforeEach(() => {
  fetchMock = vi.fn(async (path: string) => ({
    ok: true,
    status: 200,
    headers: { get: () => "application/json" },
    json: async () => hours[path] ?? [],
  }))
  vi.stubGlobal("fetch", fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe("D-0027 — transport des descendants", () => {
  test("descend les enfants directs puis les petits-enfants, sans route globale", async () => {
    const rows = await listChildSessions("root")

    expect(rows.map((row) => [row.id, row.parentID])).toEqual([
      ["child", "root"],
      ["grand", "child"],
    ])
    const paths = fetchMock.mock.calls.map((call) => call[0])
    expect(paths).toEqual(["/session/root/children", "/session/child/children", "/session/grand/children"])
    expect(paths.some((path) => path.startsWith("/session?"))).toBe(false)
  })

  test("un cycle ne boucle pas, et un enfant déjà vu n'est pas dupliqué", async () => {
    hours["/session/grand/children"] = [info("root", "grand"), info("child", "grand")]
    const rows = await listChildSessions("root")
    expect(rows.map((row) => row.id)).toEqual(["child", "grand"])
    // `grand` a bien été visité, mais ses deux enfants sont déjà connus : aucune requête en plus.
    expect(fetchMock.mock.calls.length).toBe(3)
  })
})
