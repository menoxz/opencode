import { afterEach, describe, expect, test, vi } from "vitest"
import { TransportError } from "./client"
import { revertSession, unrevertSession } from "./revert"

/**
 * Les deux routes du point de reprise, tenues par des **doublures de `fetch`** : ce qui se vérifie ici
 * est l'URL, la méthode, le corps exact et le contrat d'erreur — pas une session réelle. Aucun appel
 * réseau n'a lieu dans ce fichier.
 *
 * Le contrat vient de `docs/context/revert-api.md` (F1–F11) : `revert` prend `{ messageID, partID? }`,
 * `unrevert` n'a **aucun corps**, et les deux rendent la session mise à jour.
 */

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

const SESSION = { id: "ses_1", title: "Une session", time: { created: 1, updated: 2 } }

function call(fetchMock: ReturnType<typeof vi.fn>, index = 0): [string, RequestInit] {
  return fetchMock.mock.calls[index] as unknown as [string, RequestInit]
}

describe("revertSession", () => {
  test("envoie l'URL, la méthode et le corps exact, avec `partID`", async () => {
    const fetchMock = vi.fn(async () => reply({ ...SESSION, revert: { messageID: "msg_2", partID: "prt_3" } }))
    vi.stubGlobal("fetch", fetchMock)

    const session = await revertSession("ses_1", "msg_2", "prt_3")

    const [path, init] = call(fetchMock)
    expect(path).toBe("/session/ses_1/revert")
    expect(init.method).toBe("POST")
    expect((init.headers as Record<string, string>)["content-type"]).toBe("application/json")
    expect(init.body).toBe('{"messageID":"msg_2","partID":"prt_3"}')
    expect(session.id).toBe("ses_1")
    expect(session.revert).toMatchObject({ messageID: "msg_2", partID: "prt_3" })
  })

  test("omet `partID` plutôt que de l'envoyer vide", async () => {
    const fetchMock = vi.fn(async () => reply({ ...SESSION, revert: { messageID: "msg_2" } }))
    vi.stubGlobal("fetch", fetchMock)

    await revertSession("ses_1", "msg_2")

    expect(call(fetchMock)[1].body).toBe('{"messageID":"msg_2"}')
  })

  test("un `partID` fait d'espaces est omis lui aussi", async () => {
    const fetchMock = vi.fn(async () => reply({ ...SESSION, revert: { messageID: "msg_2" } }))
    vi.stubGlobal("fetch", fetchMock)

    await revertSession("ses_1", "msg_2", "   ")

    expect(call(fetchMock)[1].body).toBe('{"messageID":"msg_2"}')
  })

  test("un identifiant de message vide échoue sans partir sur le réseau", async () => {
    const fetchMock = vi.fn(async () => reply(SESSION))
    vi.stubGlobal("fetch", fetchMock)

    await expect(revertSession("ses_1", "  ")).rejects.toBeInstanceOf(TransportError)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  test("un 409 conserve le statut ET le message du serveur", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => reply({ name: "SessionBusyError", data: { message: "Session is busy" } }, { status: 409 })),
    )

    const failure = revertSession("ses_1", "msg_2")
    await expect(failure).rejects.toBeInstanceOf(TransportError)
    await expect(failure).rejects.toMatchObject({ status: 409 })
    await expect(failure).rejects.toThrow(/Session is busy/)
  })

  test("un 400 conserve le message du serveur", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply({ message: "messageID is required" }, { status: 400 })))

    await expect(revertSession("ses_1", "msg_2")).rejects.toThrow(/messageID is required/)
  })

  test("un 500 reste une erreur, même sans texte serveur", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply({}, { status: 500 })))

    const failure = revertSession("ses_1", "msg_2")
    await expect(failure).rejects.toBeInstanceOf(TransportError)
    await expect(failure).rejects.toMatchObject({ status: 500 })
    await expect(failure).rejects.toThrow(/HTTP 500/)
  })

  test("une réponse sans identifiant de session est une erreur, pas une session vide", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => reply({ title: "sans id" })))

    await expect(revertSession("ses_1", "msg_2")).rejects.toThrow(/did not return a session/)
  })
})

describe("unrevertSession", () => {
  test("n'envoie aucun corps", async () => {
    const fetchMock = vi.fn(async () => reply(SESSION))
    vi.stubGlobal("fetch", fetchMock)

    const session = await unrevertSession("ses_1")

    const [path, init] = call(fetchMock)
    expect(path).toBe("/session/ses_1/unrevert")
    expect(init.method).toBe("POST")
    expect(init.body).toBeUndefined()
    expect((init.headers as Record<string, string>)["content-type"]).toBeUndefined()
    expect(session.id).toBe("ses_1")
    expect(session.revert).toBeUndefined()
  })

  test("un 409 lève avec le message du serveur", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => reply({ name: "SessionBusyError", data: { message: "Session is busy" } }, { status: 409 })),
    )

    const failure = unrevertSession("ses_1")
    await expect(failure).rejects.toMatchObject({ status: 409 })
    await expect(failure).rejects.toThrow(/Session is busy/)
  })
})
