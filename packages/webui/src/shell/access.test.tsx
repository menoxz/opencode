import { beforeEach, describe, expect, test, vi } from "vitest"
import { render } from "solid-js/web"
import { AccessSheet } from "./AccessSheet"

/**
 * La feuille d'accès, testée sur ce qui peut mentir sans casser le rendu :
 *  - elle doit lire et écrire **le dossier qu'on lui donne**, pas un dossier par défaut ;
 *  - « Saved » ne s'affiche qu'après un `ok` du transport — un échec montre son message ;
 *  - choisir la valeur déjà en place n'envoie aucune requête.
 *
 * Le transport est simulé : la fusion, la relecture et le cas `*` sont testés dans
 * `transport/permission-config.test.ts`, là où ils vivent.
 */

const transport = vi.hoisted(() => ({ readPermission: vi.fn(), writePermission: vi.fn() }))

vi.mock("../transport/permission-config", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../transport/permission-config")>()
  return { ...actual, readPermission: transport.readPermission, writePermission: transport.writePermission }
})

const DIRECTORY = "C:\\work"

function mount() {
  const root = document.createElement("div")
  document.body.appendChild(root)
  const dispose = render(() => <AccessSheet open directory={DIRECTORY} onClose={() => undefined} />, root)
  return {
    root,
    dispose: () => {
      dispose()
      root.remove()
    },
  }
}

/** Laisse tourner la lecture (promesse) puis le rendu qui en dépend. */
const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

function rowOf(root: HTMLElement, label: string): Element {
  const found = [...root.querySelectorAll(".access-row")].find((node) => node.textContent?.includes(label))
  if (!found) throw new Error(`ligne absente : ${label}`)
  return found
}

function choiceOf(row: Element, label: string): HTMLButtonElement {
  const found = [...row.querySelectorAll("button")].find((button) => button.textContent?.trim() === label)
  if (!found) throw new Error(`choix absent : ${label}`)
  return found as HTMLButtonElement
}

beforeEach(() => {
  transport.readPermission.mockReset()
  transport.writePermission.mockReset()
})

describe("AccessSheet", () => {
  test("lit le périmètre du dossier reçu et l'affiche", async () => {
    transport.readPermission.mockResolvedValue({ bash: "deny", "*": "allow" })
    const { root, dispose } = mount()
    await flush()

    expect(transport.readPermission).toHaveBeenCalledWith(expect.objectContaining({ directory: DIRECTORY }))
    expect(root.querySelector(".access-folder")?.textContent).toBe(DIRECTORY)
    expect(rowOf(root, "Run commands").textContent).toContain("Deny")
    // Le joker est une règle, pas un défaut tu : la feuille le dit.
    expect(root.textContent).toContain("Every tool without its own rule uses allow")
    dispose()
  })

  test("un choix écrit une seule fois, avec le dossier, puis annonce « saved »", async () => {
    transport.readPermission.mockResolvedValue({ bash: "deny" })
    transport.writePermission.mockResolvedValue({ ok: true, tool: "bash", action: "allow", rules: { bash: "allow" } })
    const { root, dispose } = mount()
    await flush()

    choiceOf(rowOf(root, "Run commands"), "Allow").click()
    await flush()

    expect(transport.writePermission).toHaveBeenCalledTimes(1)
    expect(transport.writePermission).toHaveBeenCalledWith("bash", "allow", { directory: DIRECTORY })
    expect(root.querySelector('[role="status"]')?.textContent).toContain("saved")
    dispose()
  })

  test("un échec affiche le message exact et n'annonce aucun succès", async () => {
    transport.readPermission.mockResolvedValue({ bash: "deny" })
    transport.writePermission.mockResolvedValue({
      ok: false,
      tool: "bash",
      action: "allow",
      reason: "write-failed",
      message: "PATCH /config?directory=C%3A%5Cwork → HTTP 400",
      status: 400,
    })
    const { root, dispose } = mount()
    await flush()

    choiceOf(rowOf(root, "Run commands"), "Allow").click()
    await flush()

    expect(root.querySelector('[role="alert"]')?.textContent).toContain("HTTP 400")
    expect(root.querySelector('[role="status"]')).toBeNull()
    dispose()
  })

  test("la valeur déjà en place n'est pas réécrite", async () => {
    transport.readPermission.mockResolvedValue({ bash: "deny" })
    const { root, dispose } = mount()
    await flush()

    const current = choiceOf(rowOf(root, "Run commands"), "Deny")
    expect(current.disabled).toBe(true)
    current.click()
    await flush()
    expect(transport.writePermission).not.toHaveBeenCalled()
    dispose()
  })

  test("une table de motifs est annoncée, et un choix la remplace", async () => {
    transport.readPermission.mockResolvedValue({ bash: { "git *": "deny", "rm *": "deny" } })
    transport.writePermission.mockResolvedValue({ ok: true, tool: "bash", action: "ask", rules: { bash: "ask" } })
    const { root, dispose } = mount()
    await flush()

    const bash = rowOf(root, "Run commands")
    expect(bash.textContent).toContain("2 patterns")
    expect(bash.textContent).toContain("Choosing an action replaces")

    choiceOf(bash, "Ask").click()
    await flush()
    expect(transport.writePermission).toHaveBeenCalledWith("bash", "ask", { directory: DIRECTORY })
    dispose()
  })

  test("une lecture refusée s'affiche au lieu d'être avalée", async () => {
    transport.readPermission.mockRejectedValue(new Error("GET /config → HTTP 500"))
    const { root, dispose } = mount()
    await flush()

    expect(root.querySelector('[role="alert"]')?.textContent).toContain("HTTP 500")
    expect(root.textContent).toContain("Try again")
    dispose()
  })
})
