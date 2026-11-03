import { afterEach, describe, expect, test, vi } from "vitest"
import { getJSON, postJSON, TransportError } from "./client"

/**
 * Le client du transport, testé sur ses **échecs** — c'est là qu'il compte.
 *
 * Le cas qui a motivé ce fichier est mesuré : le 2026-11-03, un préfixe absent de
 * `vite.config.ts` → `API_PREFIXES` a fait servir `index.html` avec un **status 200**. Un client qui
 * se contente de `res.json()` rend alors un objet HTML, et l'écran affiche « aucun projet » au lieu
 * de la panne. Trois tests ci-dessous existent pour que ce cas reste une erreur visible.
 */

/** Une réponse factice : `Response` n'existe pas de façon fiable sous jsdom, et on ne veut pas en dépendre. */
function reply(body: unknown, options: { status?: number; type?: string | null } = {}): Response {
  const status = options.status ?? 200
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => options.type ?? "application/json" },
    json: async () => body,
  } as unknown as Response
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe("getJSON", () => {
  test("rend le corps décodé", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply({ projects: 27 })))
    expect(await getJSON("/project")).toEqual({ projects: 27 })
  })

  test("une réponse HTML avec un 200 est une erreur de transport, pas un objet vide", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply("<html>", { type: "text/html" })))
    await expect(getJSON("/inconnu")).rejects.toBeInstanceOf(TransportError)
    await expect(getJSON("/inconnu")).rejects.toThrow(/Expected JSON/)
  })

  test("un statut non 2xx porte son statut", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply({}, { status: 500 })))
    await expect(getJSON("/session")).rejects.toMatchObject({ status: 500 })
  })

  test("un réseau en échec devient une TransportError", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("failed to fetch")
      }),
    )
    await expect(getJSON("/session")).rejects.toBeInstanceOf(TransportError)
  })

  test("un abandon n'est pas déguisé en erreur de transport", async () => {
    const controller = new AbortController()
    controller.abort()
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new DOMException("aborted", "AbortError")
      }),
    )
    await expect(getJSON("/session", controller.signal)).rejects.toBeInstanceOf(DOMException)
  })
})

describe("postJSON", () => {
  test("envoie la méthode, le type et le corps sérialisé", async () => {
    const fetchMock = vi.fn(async () => reply({ id: "ses_1" }))
    vi.stubGlobal("fetch", fetchMock)

    await postJSON("/session", { title: "New session" })

    const [path, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(path).toBe("/session")
    expect(init.method).toBe("POST")
    expect((init.headers as Record<string, string>)["content-type"]).toBe("application/json")
    expect(init.body).toBe('{"title":"New session"}')
  })
})
