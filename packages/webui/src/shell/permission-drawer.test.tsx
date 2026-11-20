import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { render } from "solid-js/web"
import { PermissionDrawer } from "./PermissionDrawer"
import { chatState, patchChat, releaseChat } from "./live"
import { replyPermission } from "../transport/interactions"
import type { PermissionRequest } from "../domain/stream"

/**
 * Le tiroir de permission (ADR-017 §H L3) : trois issues, **aucun retrait optimiste**, et une phrase
 * qui ne peut pas être le nom d'outil ni le JSON des arguments.
 *
 * Le transport est doublé (`replyPermission`) : ce qui se vérifie ici est l'ordre des gestes — on
 * n'efface la demande qu'**après** une réponse réussie —, pas la route elle-même.
 */

vi.mock("../transport/interactions", () => ({ replyPermission: vi.fn() }))

const SESSION = "ses_l3_permission"

function request(overrides: Partial<PermissionRequest> = {}): PermissionRequest {
  return { id: "p1", sessionID: SESSION, permission: "bash", patterns: ["npm test"], always: [], ...overrides }
}

function seed(entry: PermissionRequest) {
  patchChat(SESSION, (current) => ({ ...current, permissions: [entry] }))
}

function mount() {
  const root = document.createElement("div")
  document.body.appendChild(root)
  const dispose = render(() => <PermissionDrawer sessionId={SESSION} />, root)
  return {
    root,
    dispose: () => {
      dispose()
      root.remove()
    },
  }
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0))
const flush = async () => {
  await tick()
  await tick()
}

const labels = (root: HTMLElement) =>
  [...root.querySelectorAll(".ui-drawer-foot .ui-button-label")].map((node) => node.textContent)

beforeEach(() => {
  releaseChat()
  vi.clearAllMocks()
  document.body.innerHTML = ""
  vi.mocked(replyPermission).mockResolvedValue(undefined)
})

afterEach(() => {
  releaseChat()
})

describe("PermissionDrawer", () => {
  test("sans demande en attente, aucun tiroir n'est monté", () => {
    const { root, dispose } = mount()
    expect(root.querySelector('[role="dialog"]')).toBeNull()
    expect(document.querySelectorAll(".control-permission").length).toBe(0)
    dispose()
  })

  test("trois issues, dans l'ordre : once, always, reject", async () => {
    seed(request())
    const { root, dispose } = mount()
    await flush()

    expect(root.querySelector('[role="dialog"]')).not.toBeNull()
    expect(root.querySelector("[data-permission]")?.getAttribute("data-permission")).toBe("bash")
    expect(labels(root)).toEqual(["Allow once", "Always allow", "Reject"])
    dispose()
  })

  test("la phrase nomme l'action et son objet, jamais le nom d'outil ni le JSON", async () => {
    seed(request())
    const { root, dispose } = mount()
    await flush()

    const phrase = root.querySelector(".ui-drawer-text")?.textContent ?? ""
    expect(phrase).toBe("Run a command: npm test")
    expect(phrase).not.toContain("bash")
    expect(phrase).not.toContain("{")

    const body = root.textContent ?? ""
    expect(body).not.toContain('"command"')
    expect(body).not.toContain("bash")
    dispose()
  })

  test("Reject appelle replyPermission avec reject", async () => {
    seed(request())
    const { root, dispose } = mount()
    await flush()

    const buttons = [...root.querySelectorAll<HTMLButtonElement>(".ui-drawer-foot button")]
    buttons[2].click()
    await flush()

    expect(replyPermission).toHaveBeenCalledWith("p1", "reject")
    dispose()
  })

  test("un succès retire la demande, et le tiroir avec elle", async () => {
    seed(request())
    const { root, dispose } = mount()
    await flush()

    ;[...root.querySelectorAll<HTMLButtonElement>(".ui-drawer-foot button")][0].click()
    await flush()

    expect(replyPermission).toHaveBeenCalledWith("p1", "once")
    expect(chatState(SESSION).permissions).toEqual([])
    expect(root.querySelector('[role="dialog"]')).toBeNull()
    dispose()
  })

  test("un échec affiche le message exact, laisse le tiroir ouvert et la demande en place", async () => {
    vi.mocked(replyPermission).mockRejectedValue(new Error("POST /permission/p1/reply → HTTP 500"))
    seed(request())
    const { root, dispose } = mount()
    await flush()

    ;[...root.querySelectorAll<HTMLButtonElement>(".ui-drawer-foot button")][2].click()
    await flush()

    expect(root.querySelector('[role="alert"]')?.textContent).toContain("HTTP 500")
    expect(root.querySelector('[role="dialog"]')).not.toBeNull()
    expect(chatState(SESSION).permissions.map((entry) => entry.id)).toEqual(["p1"])
    // Les trois issues redeviennent disponibles : l'échec n'enferme pas l'utilisateur.
    expect([...root.querySelectorAll<HTMLButtonElement>(".ui-drawer-foot button")].every((node) => !node.disabled)).toBe(
      true,
    )
    dispose()
  })

  test("pendant l'envoi, les trois issues sont désactivées", async () => {
    let release: () => void = () => undefined
    vi.mocked(replyPermission).mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          release = resolve
        }),
    )
    seed(request())
    const { root, dispose } = mount()
    await flush()

    ;[...root.querySelectorAll<HTMLButtonElement>(".ui-drawer-foot button")][0].click()
    await tick()

    const buttons = [...root.querySelectorAll<HTMLButtonElement>(".ui-drawer-foot button")]
    expect(buttons.every((node) => node.disabled)).toBe(true)

    release()
    await flush()
    expect(root.querySelector('[role="dialog"]')).toBeNull()
    dispose()
  })

  test("une seconde demande prend la place après résolution", async () => {
    patchChat(SESSION, (current) => ({
      ...current,
      permissions: [request(), request({ id: "p2", patterns: ["npm run build"] })],
    }))
    const { root, dispose } = mount()
    await flush()

    expect(root.querySelector("[data-permission]")?.getAttribute("data-permission")).toBe("bash")
    ;[...root.querySelectorAll<HTMLButtonElement>(".ui-drawer-foot button")][0].click()
    await flush()

    expect(chatState(SESSION).permissions.map((entry) => entry.id)).toEqual(["p2"])
    expect(root.querySelector(".ui-drawer-text")?.textContent).toBe("Run a command: npm run build")
    dispose()
  })
})
