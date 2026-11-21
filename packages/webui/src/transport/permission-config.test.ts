import { afterEach, describe, expect, test, vi } from "vitest"
import { mergePermissionRules, parsePermissionRules, readPermission, writePermission } from "./permission-config"

/**
 * Le transport du périmètre, testé sur les trois choses qui peuvent se casser sans bruit :
 *  - le corps du `PATCH` : une forme inventée passerait le typecheck et le serveur répondrait `400` ;
 *  - la **fusion** : un corps qui porte l'objet `permission` entier figerait dans `config.json` les
 *    valeurs héritées, et un serveur qui remplace répondrait `200` sans garder les autres règles ;
 *  - la **relecture** : sans elle, un `ok` ne dit rien de ce qui est resté sur le disque.
 *
 * Le faux serveur reproduit la fusion réelle (`packages/opencode/src/config/config.ts:996`) ; le mode
 * `replace` reproduit celle qu'on veut détecter.
 */

type Call = { method: string; url: string; body?: unknown }

function reply(body: unknown, options: { status?: number; type?: string | null } = {}): Response {
  const status = options.status ?? 200
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => options.type ?? "application/json" },
    json: async () => body,
  } as unknown as Response
}

/** `mergeDeep` du serveur, réduit à ce qu'un `PATCH` partiel peut produire : la clé écrite gagne. */
function deepMerge(base: unknown, patch: unknown): unknown {
  const plain = (value: unknown) => typeof value === "object" && value !== null && !Array.isArray(value)
  if (!plain(base) || !plain(patch)) return patch
  const merged: Record<string, unknown> = { ...(base as Record<string, unknown>) }
  for (const [key, value] of Object.entries(patch as Record<string, unknown>)) {
    merged[key] = deepMerge((base as Record<string, unknown>)[key], value)
  }
  return merged
}

function fakeConfig(
  options: {
    permission?: unknown
    status?: number
    mode?: "merge" | "replace" | "keep-patterns"
    /** Le serveur rend chaque scalaire sous la forme normalisée `{ "*": action }`. */
    readForm?: "star"
    /** Le `PATCH` répond `200` sans rien garder : la relecture doit refuser un succès. */
    dropWrites?: boolean
  } = {},
) {
  let permission = options.permission
  const calls: Call[] = []
  const stored = () =>
    options.readForm === "star" && typeof permission === "object" && permission !== null
      ? Object.fromEntries(
          Object.entries(permission as Record<string, unknown>).map(([tool, rule]) => [
            tool,
            typeof rule === "string" ? { "*": rule } : rule,
          ]),
        )
      : permission
  const fetchMock = vi.fn(async (url: string, init: RequestInit = {}) => {
    const method = init.method ?? "GET"
    const body = typeof init.body === "string" ? JSON.parse(init.body) : undefined
    calls.push({ method, url, body })
    // Le refus porte sur l'**écriture** : un `GET` en 400 serait une autre panne, testée à part.
    if (options.status && method === "PATCH") return reply({}, { status: options.status })
    if (method !== "PATCH") return reply({ model: "opencode-go/deepseek-v4.1-flash", permission: stored() })
    const patch = (body as { permission?: Record<string, unknown> }).permission ?? {}
    if (options.dropWrites) return reply({ permission })
    if (options.mode === "replace") permission = patch
    else if (options.mode === "keep-patterns") {
      /**
       * La fusion qui garde les motifs nommés et pose l'action écrite sur le `*` : c'est la forme que
       * le schéma serveur décrit (`config/permission.ts:45-46`) et celle qui doit passer pour un
       * succès, puisque `{ "*": "deny", "git *": "ask" }` et `"deny"` disent la même chose des cibles
       * non nommées.
       */
      const base = typeof permission === "object" && permission !== null ? (permission as Record<string, unknown>) : {}
      const next: Record<string, unknown> = { ...base }
      for (const [tool, value] of Object.entries(patch)) {
        const current = base[tool]
        const plain = typeof current === "object" && current !== null && !Array.isArray(current)
        next[tool] = typeof value === "string" && plain ? { ...(current as object), "*": value } : deepMerge(current, value)
      }
      permission = next
    } else permission = deepMerge(permission, patch)
    return reply({ permission })
  })
  vi.stubGlobal("fetch", fetchMock)
  return { calls, fetchMock, patches: () => calls.filter((call) => call.method === "PATCH"), stored }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe("parsePermissionRules", () => {
  test("le raccourci d'une action vaut pour tous les outils", () => {
    expect(parsePermissionRules("allow")).toEqual({ "*": "allow" })
  })

  test("une table cible→action est conservée telle quelle", () => {
    expect(parsePermissionRules({ bash: { "git *": "allow", "rm *": "deny" }, read: "deny" })).toEqual({
      bash: { "git *": "allow", "rm *": "deny" },
      read: "deny",
    })
  })

  test("une entrée qui ne nomme pas une action est écartée, les autres restent", () => {
    expect(parsePermissionRules({ read: "deny", bash: "sometimes", grep: 42 })).toEqual({ read: "deny" })
    expect(parsePermissionRules(undefined)).toEqual({})
    expect(parsePermissionRules(["allow"])).toEqual({})
  })
})

describe("mergePermissionRules", () => {
  test("ajoute la clé sans toucher aux autres, et ne mute pas l'entrée", () => {
    const before = { read: "allow", bash: { "git *": "deny" } } as const
    const after = mergePermissionRules(before, "edit", "ask")
    expect(after).toEqual({ read: "allow", bash: { "git *": "deny" }, edit: "ask" })
    expect(before).toEqual({ read: "allow", bash: { "git *": "deny" } })
  })
})

describe("readPermission", () => {
  test("rend le champ permission de GET /config", async () => {
    const server = fakeConfig({ permission: { read: "allow", external_directory: "deny" } })
    expect(await readPermission()).toEqual({ read: "allow", external_directory: "deny" })
    expect(server.calls.map((call) => `${call.method} ${call.url}`)).toEqual(["GET /config"])
  })

  test("une config sans permission rend zéro règle plutôt que d'inventer un défaut", async () => {
    fakeConfig({})
    expect(await readPermission()).toEqual({})
  })
})

describe("writePermission", () => {
  test("le corps du PATCH ne porte que la clé modifiée", async () => {
    const server = fakeConfig({ permission: { read: "allow", bash: "deny", external_directory: "deny" } })
    const result = await writePermission("bash", "allow")

    expect(server.patches()).toHaveLength(1)
    const [call] = server.patches()
    expect(call.method).toBe("PATCH")
    expect(call.url).toBe("/config")
    expect(call.body).toEqual({ permission: { bash: "allow" } })
    expect(result.ok).toBe(true)
  })

  test("la fusion préserve les autres règles, y compris une table de motifs", async () => {
    const server = fakeConfig({ permission: { read: "allow", bash: { "git *": "deny" }, external_directory: "deny" } })
    const result = await writePermission("edit", "ask")

    expect(result).toMatchObject({ ok: true, tool: "edit", action: "ask" })
    expect(server.stored()).toEqual({ read: "allow", bash: { "git *": "deny" }, external_directory: "deny", edit: "ask" })
    if (!result.ok) throw new Error(result.message)
    expect(result.rules).toEqual({
      read: "allow",
      bash: { "git *": "deny" },
      external_directory: "deny",
      edit: "ask",
    })
  })

  test("un joker `*` en raccourci survit à l'écriture d'un outil", async () => {
    /**
     * Le cas mesuré : `permission: "allow"` est lu comme `{ "*": "allow" }`, mais la fusion du serveur
     * remplace une base qui n'est pas un objet. Envoyer `{ permission: { bash: "deny" } }` effacerait
     * donc la règle de tous les autres outils — un refus qui devient une autorisation.
     */
    const server = fakeConfig({ permission: "allow" })
    const result = await writePermission("bash", "deny")

    expect(server.patches()).toHaveLength(1)
    expect(server.patches()[0].body).toEqual({ permission: { "*": "allow", bash: "deny" } })
    expect(server.stored()).toEqual({ "*": "allow", bash: "deny" })
    expect(result.ok).toBe(true)
    if (!result.ok) throw new Error(result.message)
    expect(result.rules).toEqual({ "*": "allow", bash: "deny" })
  })

  test("un joker déjà en forme objet est réécrit tel quel, sans perdre les autres clés", async () => {
    const server = fakeConfig({ permission: { "*": "ask", read: "allow" } })
    const result = await writePermission("edit", "deny")

    expect(server.patches()[0].body).toEqual({ permission: { "*": "ask", edit: "deny" } })
    expect(server.stored()).toEqual({ "*": "ask", read: "allow", edit: "deny" })
    expect(result.ok).toBe(true)
  })

  test("sans joker, le corps reste la seule clé modifiée — aucune règle inventée", async () => {
    const server = fakeConfig({ permission: { read: "allow" } })
    await writePermission("edit", "ask")

    expect(server.patches()[0].body).toEqual({ permission: { edit: "ask" } })
    expect(Object.keys(server.stored() as Record<string, unknown>)).not.toContain("*")
  })

  test("la relecture rend la valeur écrite, et c'est elle qui fait le succès", async () => {
    const server = fakeConfig({ permission: { bash: "deny" } })
    const result = await writePermission("bash", "allow")

    if (!result.ok) throw new Error(result.message)
    expect(result.rules.bash).toBe("allow")
    expect(server.stored()).toEqual({ bash: "allow" })
    expect(server.calls.map((call) => call.method)).toEqual(["GET", "PATCH", "GET"])
  })

  test("une relecture en `{ \"*\": action }` est la même règle que le raccourci scalaire", async () => {
    /**
     * Le cas mesuré sur le serveur : `GET /config` rend `bash: "ask"` pour un outil écrit ici, et
     * `bash: { "*": "allow", … }` quand la règle vient d'un fichier — les deux formes disent la même
     * chose des cibles non nommées. Comparer les formes brutes rendait `not-persisted` sur une
     * écriture pourtant gardée (L3-9).
     */
    const server = fakeConfig({ permission: { bash: "allow" }, readForm: "star" })
    const result = await writePermission("bash", "ask")

    expect(result.ok).toBe(true)
    if (!result.ok) throw new Error(result.message)
    expect(result.rules.bash).toEqual({ "*": "ask" })
    expect(server.patches()[0].body).toEqual({ permission: { bash: "ask" } })
  })

  test("une relecture qui n'a pas gardé l'action reste un échec visible", async () => {
    const server = fakeConfig({ permission: { bash: "allow" }, dropWrites: true })
    const result = await writePermission("bash", "ask")

    expect(result.ok).toBe(false)
    if (result.ok) throw new Error("une écriture perdue ne doit pas produire de succès")
    expect(result.reason).toBe("not-persisted")
    expect(result.message).toMatch(/permission\.bash/)
    expect(result.message).toMatch(/read-back/)
    expect(server.stored()).toEqual({ bash: "allow" })
  })

  test("une table dont le `*` porte l'action écrite est un succès, même avec d'autres motifs", async () => {
    const server = fakeConfig({ permission: { bash: { "*": "deny", "git *": "ask" } }, mode: "keep-patterns" })
    const result = await writePermission("bash", "allow")

    expect(result.ok).toBe(true)
    if (!result.ok) throw new Error(result.message)
    expect(result.rules.bash).toEqual({ "*": "allow", "git *": "ask" })
    expect(server.stored()).toEqual({ bash: { "*": "allow", "git *": "ask" } })
  })

  test("une table sans `*` ne vaut pas l'action écrite : l'échec reste visible", async () => {
    fakeConfig({ permission: { bash: { "git *": "ask" } }, dropWrites: true })
    const result = await writePermission("bash", "allow")

    expect(result.ok).toBe(false)
    if (result.ok) throw new Error("une table sans joker n'a pas d'action effective")
    expect(result.reason).toBe("not-persisted")
  })

  test("un serveur qui remplace l'objet au lieu de le fusionner n'est pas un succès", async () => {
    fakeConfig({ permission: { read: "allow", external_directory: "deny" }, mode: "replace" })
    const result = await writePermission("bash", "allow")

    expect(result.ok).toBe(false)
    if (result.ok) throw new Error("un remplacement ne doit pas passer pour un succès")
    expect(result.reason).toBe("not-persisted")
    expect(result.message).toMatch(/read/)
  })

  test("une réponse non 2xx est un échec visible, avec son statut", async () => {
    fakeConfig({ permission: { bash: "deny" }, status: 400 })
    const result = await writePermission("bash", "allow")

    expect(result.ok).toBe(false)
    if (result.ok) throw new Error("un 400 ne doit pas produire de succès")
    expect(result.reason).toBe("write-failed")
    expect(result.status).toBe(400)
    expect(result.message).toMatch(/HTTP 400/)
    expect(result.message).toMatch(/PATCH/)
  })

  test("un 200 qui n'est pas du JSON est un échec, pas un objet vide", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: RequestInit = {}) =>
        init.method === "PATCH" ? reply("<html>", { type: "text/html" }) : reply({ permission: { bash: "deny" } }),
      ),
    )
    const result = await writePermission("bash", "allow")

    expect(result.ok).toBe(false)
    if (result.ok) throw new Error("une réponse HTML ne doit pas produire de succès")
    expect(result.message).toMatch(/Expected JSON/)
  })

  test("une action hors schéma n'écrit rien : aucune requête n'est envoyée", async () => {
    const server = fakeConfig({ permission: { bash: "deny" } })
    const badAction = await writePermission("bash", "sometimes")
    const badTool = await writePermission("bosh", "allow")

    expect(badAction).toMatchObject({ ok: false, reason: "invalid-action" })
    expect(badTool).toMatchObject({ ok: false, reason: "invalid-tool" })
    expect(server.fetchMock).not.toHaveBeenCalled()
    expect(server.stored()).toEqual({ bash: "deny" })
  })

  test("l'écriture et la relecture visent le même dossier", async () => {
    const server = fakeConfig({ permission: {} })
    await writePermission("read", "deny", { directory: "C:\\jeanluc\\boutikV2" })

    const urls = server.calls.map((call) => call.url)
    expect(urls).toEqual([
      "/config?directory=C%3A%5Cjeanluc%5CboutikV2",
      "/config?directory=C%3A%5Cjeanluc%5CboutikV2",
      "/config?directory=C%3A%5Cjeanluc%5CboutikV2",
    ])
  })
})
