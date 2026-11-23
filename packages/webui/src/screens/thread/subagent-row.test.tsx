import { beforeAll, beforeEach, describe, expect, test, vi } from "vitest"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { render } from "solid-js/web"
import { Thread } from "./Thread"
import { agentHue, agentIcon } from "../../domain/subagents"
import { hydrateChat, patchChat, releaseChat } from "../../shell/live"
import { getJSON } from "../../transport/client"
import { listAgentColors } from "../../transport/agents"
import { listChildSessions } from "../../transport/session"
import type { AgentSession } from "../../domain/agents"

/**
 * `D-0031` — l'identité d'une rangée de sous-agent : icône de tête, nom teinté par sa configuration,
 * libellé de session en blanc simple.
 *
 * Ces tests montent le **vrai** `Thread` et lisent le DOM rendu : une projection pure ne peut pas
 * prouver qu'une icône occupe la première place de la rangée, ni qu'un spinner la remplace. Le
 * transport est doublé (`/agent` inclus) : un test qui dépend du réseau finit désactivé.
 */

vi.mock("../../transport/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../transport/client")>()),
  getJSON: vi.fn(() => Promise.resolve([])),
}))
vi.mock("../../transport/session", () => ({
  abortSession: vi.fn(() => Promise.resolve()),
  fetchBusySessionIds: vi.fn(() => Promise.resolve(new Set<string>())),
  listChildSessions: vi.fn(() => Promise.resolve([])),
  listStreamMessages: vi.fn(() => Promise.resolve([])),
  sendPrompt: vi.fn(() => Promise.resolve()),
}))
vi.mock("../../transport/revert", () => ({
  revertSession: vi.fn(() => Promise.resolve({})),
  unrevertSession: vi.fn(() => Promise.resolve({})),
}))
vi.mock("../../transport/files", () => ({ listFileNodes: vi.fn(() => Promise.resolve([])) }))
vi.mock("../../transport/agents", () => ({
  listAgents: vi.fn(() => Promise.resolve([])),
  listAgentColors: vi.fn(() => Promise.resolve([])),
}))
vi.mock("../../transport/providers", () => ({
  listProviders: vi.fn(() => Promise.resolve({ providers: [], fallback: {} })),
}))
vi.mock("../../transport/todos", () => ({ listTodos: vi.fn(() => Promise.resolve([])) }))
vi.mock("../../transport/commands", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../transport/commands")>()),
  listCommands: vi.fn(() => Promise.resolve([])),
}))
vi.mock("../../transport/interactions", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../transport/interactions")>()),
  listPermissions: vi.fn(() => Promise.resolve([])),
  listQuestions: vi.fn(() => Promise.resolve([])),
}))

const ROOT = "ses_root"
const BUILD = "ses_build"
const QA = "ses_qa"
const MYSTERY = "ses_mystery"

const session = (id: string, parentID: string, agent: string, title: string): AgentSession => ({
  id,
  parentID,
  agent,
  title,
  created: id.length,
})

const settle = async () => {
  await new Promise((ready) => setTimeout(ready, 0))
  await new Promise((ready) => setTimeout(ready, 0))
}

function mountThread() {
  const host = document.createElement("div")
  document.body.appendChild(host)
  const dispose = render(
    () => <Thread sessionId={ROOT} title="Orchestrator" onBack={() => undefined} />,
    host,
  )
  return {
    root: host,
    dispose: () => {
      dispose()
      host.remove()
    },
  }
}

const openPanel = async (root: HTMLElement) => {
  const toggle = root.querySelector(".thread-agent-toggle") as HTMLButtonElement | null
  expect(toggle).not.toBeNull()
  toggle?.click()
  await settle()
  return root.querySelector(".agents-panel") as HTMLElement | null
}

const rowOf = (panel: HTMLElement | null, id: string) =>
  panel?.querySelector(`[data-session="${id}"]`) as HTMLElement | null

const css = () => readFileSync(resolve(process.cwd(), "src/screens/thread/thread.css"), "utf8")

/** Le corps d'une règle, ancré en début de ligne : `.agent-name {` n'attrape pas `.agent-name:hover`. */
const rule = (selector: string) => {
  const text = css()
  const start = text.indexOf(`\n${selector} {`)
  if (start < 0) throw new Error(`règle absente du CSS : ${selector}`)
  const open = text.indexOf("{", start)
  const close = text.indexOf("}", open)
  return text.slice(open, close)
}

describe("D-0031 — identité de la rangée de sous-agent", () => {
  beforeAll(() => {
    const scope = globalThis as unknown as { ResizeObserver?: unknown }
    if (typeof scope.ResizeObserver !== "function") {
      scope.ResizeObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    }
    if (typeof Element.prototype.scrollTo !== "function") {
      Element.prototype.scrollTo = (() => undefined) as typeof Element.prototype.scrollTo
    }
  })

  beforeEach(() => {
    releaseChat()
    document.body.innerHTML = ""
    vi.clearAllMocks()
    vi.mocked(listChildSessions).mockResolvedValue([
      session(BUILD, ROOT, "build", "Wire the panel"),
      session(QA, ROOT, "qa", "Verify the route"),
      session(MYSTERY, ROOT, "mystery", "Invent nothing"),
    ])
    // `build` porte une couleur hex ; `qa` n'en porte aucune ; `mystery` porte un littéral de thème.
    vi.mocked(listAgentColors).mockResolvedValue([
      { name: "build", color: "#ff5733" },
      { name: "qa" },
      { name: "mystery", color: "primary" },
    ])
    hydrateChat(BUILD, [{ id: "b1", role: "assistant", parts: [{ kind: "text", id: "b1t", text: "child" }] }])
    hydrateChat(QA, [{ id: "q1", role: "assistant", parts: [{ kind: "text", id: "q1t", text: "child" }] }])
  })

  test("AC-1 : chaque rangée commence par une icône de tête, une par rangée", async () => {
    const { root, dispose } = mountThread()
    await settle()
    const panel = await openPanel(root)

    const rows = [...(panel?.querySelectorAll(".agent-row[data-session]") ?? [])] as HTMLElement[]
    expect(rows.length).toBe(3)
    const heads = rows.map((row) => row.querySelector(".agent-head"))
    expect(heads.filter((head) => head !== null).length).toBe(rows.length)
    const icons = rows.map((row) => row.querySelector(".agent-head svg.ui-icon"))
    expect(icons.filter((icon) => icon !== null).length).toBe(rows.length)
    // L'icône est le **premier** enfant : la gauche parle avant le nom.
    for (const row of rows) {
      expect(row.children[0].classList.contains("agent-head")).toBe(true)
      expect(row.children[1].classList.contains("agent-name")).toBe(true)
    }

    dispose()
    releaseChat()
  })

  test("AC-2 : une couleur `#ff5733` de `/agent` traverse jusqu'à la variable inline de la rangée", async () => {
    const { root, dispose } = mountThread()
    await settle()
    const panel = await openPanel(root)

    const build = rowOf(panel, BUILD)
    expect(build).not.toBeNull()
    expect(build?.style.getPropertyValue("--agent-hue").trim()).toBe("#ff5733")
    // Le CSS consomme la variable, avec `--text-2` en repli.
    expect(rule(".agent-name")).toContain("color: var(--agent-hue, var(--text-2))")

    dispose()
    releaseChat()
  })

  test("AC-2 : `narrow()` conserve `color` — la source est bien `/agent`", async () => {
    const actual = await vi.importActual<typeof import("../../transport/agents")>("../../transport/agents")
    vi.mocked(getJSON).mockResolvedValue([
      { name: "build", description: "", mode: "subagent", color: "#ff5733" },
      { name: "qa", description: "", mode: "subagent" },
      { name: "bare", description: "", mode: "subagent", color: "" },
    ])
    const colors = await actual.listAgentColors()
    expect(colors).toEqual([
      { name: "build", color: "#ff5733" },
      { name: "qa", color: undefined },
      { name: "bare", color: undefined },
    ])
  })

  test("AC-3 : le libellé de session est en `--text-1`, sans graisse ni variable", async () => {
    const { root, dispose } = mountThread()
    await settle()
    const panel = await openPanel(root)

    const build = rowOf(panel, BUILD)
    const task = build?.querySelector(".agent-task") as HTMLElement | null
    expect(task).not.toBeNull()
    // La teinte est portée par la rangée pour le **nom** : le libellé n'en porte aucune.
    expect(task?.style.getPropertyValue("--agent-hue")).toBe("")
    expect(rule(".agent-task")).toContain("color: var(--text-1)")
    expect(rule(".agent-task")).toContain("font-weight: normal")
    // La troncature reste : une ligne, jamais deux.
    expect(rule(".agent-task")).toContain("text-overflow: ellipsis")

    dispose()
    releaseChat()
  })

  test("AC-4 : sans couleur exploitable, aucune variable inline et le nom garde `--text-2`", async () => {
    const { root, dispose } = mountThread()
    await settle()
    const panel = await openPanel(root)

    // `qa` n'a pas de couleur ; `mystery` porte `primary`, un littéral de thème qui n'est pas du CSS.
    for (const id of [QA, MYSTERY]) {
      const row = rowOf(panel, id)
      expect(row).not.toBeNull()
      expect(row?.style.getPropertyValue("--agent-hue")).toBe("")
    }
    expect(rule(".agent-name")).toContain("var(--text-2)")

    dispose()
    releaseChat()
  })

  test("AC-5 : un agent inconnu retombe sur l'icône `bot`, jamais sur une rangée sans icône", async () => {
    const { root, dispose } = mountThread()
    await settle()
    const panel = await openPanel(root)

    const mystery = rowOf(panel, MYSTERY)
    expect(mystery?.querySelector(".agent-head svg.ui-icon")?.getAttribute("data-icon")).toBe("bot")
    // Les agents connus portent leur propre dessin, pris dans l'union existante.
    expect(rowOf(panel, BUILD)?.querySelector(".agent-head svg.ui-icon")?.getAttribute("data-icon")).toBe(
      "square-terminal",
    )
    expect(rowOf(panel, QA)?.querySelector(".agent-head svg.ui-icon")?.getAttribute("data-icon")).toBe("shield")

    dispose()
    releaseChat()
  })

  test("AC-6 : pendant `busy`, le spinner occupe la place de l'icône — un seul enfant", async () => {
    const { root, dispose } = mountThread()
    await settle()
    const panel = await openPanel(root)

    const qa = rowOf(panel, QA)
    expect(qa?.querySelectorAll(".agent-head svg.ui-icon").length).toBe(1)

    patchChat(QA, (state) => ({ ...state, status: "busy" }))
    await settle()

    const head = qa?.querySelector(".agent-head") as HTMLElement
    expect(head.children.length).toBe(1)
    expect(head.children[0].classList.contains("ui-spinner")).toBe(true)
    expect(head.querySelector("svg")).toBeNull()
    // L'autre rangée n'a pas bougé : l'état reste local à sa ligne.
    expect(rowOf(panel, BUILD)?.querySelector(".agent-head svg.ui-icon")).not.toBeNull()

    dispose()
    releaseChat()
  })
})

describe("D-0031 — projections pures de l'identité", () => {
  test("`agentIcon` choisit dans l'union `IconName` et retombe sur `bot`", () => {
    expect(agentIcon("web-explorer")).toBe("search")
    expect(agentIcon("qa")).toBe("shield")
    expect(agentIcon("executor")).toBe("square-terminal")
    expect(agentIcon("architect")).toBe("workflow")
    expect(agentIcon("writer")).toBe("file-text")
    expect(agentIcon("general")).toBe("bot")
    expect(agentIcon("")).toBe("bot")
  })

  test("`agentHue` n'accepte qu'un hex `#RRGGBB`", () => {
    expect(agentHue([{ name: "build", color: "#FF5733" }], "build")).toBe("#FF5733")
    expect(agentHue([{ name: "build", color: "primary" }], "build")).toBeUndefined()
    expect(agentHue([{ name: "build", color: "#f53" }], "build")).toBeUndefined()
    expect(agentHue([{ name: "build" }], "build")).toBeUndefined()
    expect(agentHue([], "build")).toBeUndefined()
  })
})
