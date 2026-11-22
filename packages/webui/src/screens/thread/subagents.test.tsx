import { beforeAll, beforeEach, describe, expect, test, vi } from "vitest"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { render } from "solid-js/web"
import { Thread } from "./Thread"
import { chatState, hydrateChat, patchChat, releaseChat } from "../../shell/live"
import { listChildSessions, listStreamMessages, sendPrompt } from "../../transport/session"
import type { AgentSession } from "../../domain/agents"
import type { StreamMessage } from "../../domain/stream"
import { clearSubagentHistory } from "./parts/SubagentNode"

/**
 * `D-0027` / `SA1` — la feuille Sub-agents, la navigation vers le fil enfant, le compositeur partagé
 * et le statut par ligne (`AC-1`…`AC-5`, `AC-7`, `AC-8`).
 *
 * Ce que ces tests prouvent, et que la projection pure ne peut pas prouver : **ce qui est monté**. Une
 * ligne qui porte le bon identifiant ne dit pas que le clic change la session affichée ; un enfant
 * hydraté ne dit pas que son message n'apparaît pas aussi dans le fil du parent. On mesure donc le DOM
 * rendu par le vrai `Thread`, avec le transport doublé — un test qui dépend du réseau finit désactivé.
 */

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
vi.mock("../../transport/agents", () => ({ listAgents: vi.fn(() => Promise.resolve([])) }))
vi.mock("../../transport/providers", () => ({ listProviders: vi.fn(() => Promise.resolve({ providers: [], fallback: {} })) }))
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
const CHILD = "ses_child"
const GRAND = "ses_grand"
const OTHER = "ses_child_two"
const STRANGER = "ses_stranger"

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
  const root = document.createElement("div")
  document.body.appendChild(root)
  const dispose = render(
    () => <Thread sessionId={ROOT} title="Orchestrator" onBack={() => undefined} />,
    root,
  )
  return {
    root,
    dispose: () => {
      dispose()
      root.remove()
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

/** Le corps défilant, avec une position **réelle** : jsdom n'en calcule aucune. */
function stubScroll(body: HTMLElement, initial = 0) {
  let value = initial
  Object.defineProperty(body, "scrollTop", {
    configurable: true,
    get: () => value,
    set: (next: number) => {
      value = next
    },
  })
  return {
    get value() {
      return value
    },
    set: (next: number) => {
      value = next
    },
  }
}

const send = async (root: HTMLElement, text: string) => {
  const field = root.querySelector(".start-input") as HTMLElement
  field.textContent = text
  field.dispatchEvent(new Event("input", { bubbles: true }))
  field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }))
  await settle()
}

describe("D-0027 SA1 — sous-agents : liste, navigation, compositeur", () => {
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
    vi.mocked(listStreamMessages).mockResolvedValue([])
    vi.mocked(sendPrompt).mockResolvedValue(undefined)
    vi.mocked(listChildSessions).mockResolvedValue([
      session(CHILD, ROOT, "qa", "Verify the restored data"),
      session(GRAND, CHILD, "web-explorer", "Inspect the route"),
      session(OTHER, ROOT, "writer", "Draft the note"),
      // Un frère d'un autre arbre : il ne doit produire aucune ligne sous cette racine.
      session(STRANGER, "ses_elsewhere", "builder", "Not a descendant"),
    ])
    hydrateChat(ROOT, [
      { id: "r1", role: "user", parts: [{ kind: "text", id: "rq1", text: "root question" }] },
      { id: "r2", role: "assistant", parts: [{ kind: "text", id: "ra2", text: "root answer" }] },
    ])
    hydrateChat(CHILD, [
      { id: "c1", role: "user", parts: [{ kind: "text", id: "cq1", text: "child request" }] },
      { id: "c2", role: "assistant", parts: [{ kind: "text", id: "ca2", text: "child answer" }] },
    ])
    hydrateChat(GRAND, [
      { id: "g1", role: "assistant", parts: [{ kind: "text", id: "ga1", text: "grand answer" }] },
    ])
    hydrateChat(OTHER, [
      { id: "o1", role: "assistant", parts: [{ kind: "text", id: "oa1", text: "second child only" }] },
    ])
  })

  test("AC-1 : la feuille s'ouvre par l'action existante et liste les descendants, indentés par profondeur", async () => {
    const { root, dispose } = mountThread()
    await settle()

    // Au repos, aucune feuille : l'action n'est pas un panneau permanent.
    expect(root.querySelector(".agents-panel")).toBeNull()
    const panel = await openPanel(root)

    const rows = [...(panel?.querySelectorAll("[data-session]") ?? [])]
    expect(rows.map((row) => row.getAttribute("data-session"))).toEqual([CHILD, GRAND, OTHER])
    expect(rows.map((row) => row.getAttribute("data-depth"))).toEqual(["0", "1", "0"])
    // Le frère d'un autre arbre n'est pas un descendant de la racine affichée.
    expect(panel?.querySelector(`[data-session="${STRANGER}"]`)).toBeNull()
    // Une seule liste aplatie : la profondeur est une donnée de la ligne, pas une imbrication.
    expect(panel?.querySelectorAll("ul.agents-list").length).toBe(1)
    expect(panel?.querySelectorAll("ul ul").length).toBe(0)

    dispose()
    releaseChat()
  })

  test("AC-2 : un clic ouvre le fil de l'enfant dans le Thread principal, avec un fil d'Ariane", async () => {
    const { root, dispose } = mountThread()
    await settle()
    const panel = await openPanel(root)

    ;(panel?.querySelector(`[data-session="${CHILD}"]`) as HTMLButtonElement).click()
    await settle()

    // Le même composant, une autre session : pas de second chat dans le panneau.
    expect((root.querySelector(".thread") as HTMLElement).getAttribute("data-session")).toBe(CHILD)
    expect(root.querySelector(".agents-panel .agent-chat")).toBeNull()
    const crumb = root.querySelector(".thread-crumb")
    expect(crumb).not.toBeNull()
    expect(crumb?.querySelector(".thread-crumb-back")?.textContent).toContain("Orchestrator")
    expect(crumb?.querySelector(".thread-crumb-current")?.textContent).toContain("qa")
    // Le contenu affiché est celui de l'enfant, et **rien** du parent ne coexiste avec lui.
    expect(root.querySelector(".thread-body")?.textContent).toContain("child answer")
    expect(root.querySelector(".thread-body")?.textContent).not.toContain("root answer")

    dispose()
    releaseChat()
  })

  test("AC-2 : le retour au parent ne recharge rien, garde ses tours et restaure son défilement", async () => {
    hydrateChat(ROOT, [
      { id: "r1", role: "user", parts: [{ kind: "text", id: "rq1", text: "root question" }] },
      { id: "r2", role: "assistant", parts: [{ kind: "text", id: "ra2", text: "root answer" }] },
    ])
    const { root, dispose } = mountThread()
    await settle()
    const body = root.querySelector(".thread-body") as HTMLElement
    const scroll = stubScroll(body, 321)
    vi.mocked(listStreamMessages).mockClear()

    const panel = await openPanel(root)
    ;(panel?.querySelector(`[data-session="${CHILD}"]`) as HTMLButtonElement).click()
    await settle()
    expect(scroll.value).toBe(321)

    ;(root.querySelector(".thread-crumb-back") as HTMLButtonElement).click()
    await settle()

    expect((root.querySelector(".thread") as HTMLElement).getAttribute("data-session")).toBe(ROOT)
    expect(root.querySelectorAll(".thread-body .turn").length).toBe(2)
    expect(root.querySelector(".thread-body")?.textContent).toContain("root answer")
    // Aucune relecture REST : le store par session suffit, et le retour ne rejoue pas l'historique.
    expect(vi.mocked(listStreamMessages)).not.toHaveBeenCalled()
    expect(scroll.value).toBe(321)

    dispose()
    releaseChat()
  })

  test("AC-3 : le compositeur du Thread cible l'enfant et son message apparaît côté enfant", async () => {
    const { root, dispose } = mountThread()
    await settle()
    const panel = await openPanel(root)
    ;(panel?.querySelector(`[data-session="${CHILD}"]`) as HTMLButtonElement).click()
    await settle()

    await send(root, "hello child")

    expect(vi.mocked(sendPrompt)).toHaveBeenCalledTimes(1)
    expect(vi.mocked(sendPrompt).mock.calls[0][0]).toBe(CHILD)
    // Le message envoyé arrive par le flux : on applique la réponse du serveur à la **bonne** session.
    patchChat(CHILD, (state) => ({
      ...state,
      order: [...state.order, "c3"],
      messages: {
        ...state.messages,
        c3: { id: "c3", role: "user", parts: [{ kind: "text", id: "cq3", text: "hello child" }] },
      },
    }))
    await settle()

    expect(root.querySelector(".thread-body")?.textContent).toContain("hello child")
    expect(chatState(ROOT).messages.c3).toBeUndefined()
    // Un seul compositeur : celui du Thread, pas un second dans la feuille.
    expect(root.querySelectorAll(".start").length).toBe(1)

    dispose()
    releaseChat()
  })

  test("AC-3 : un enfant occupé refuse l'envoi avec un message près de la saisie (Q2=b)", async () => {
    const { root, dispose } = mountThread()
    await settle()
    const panel = await openPanel(root)
    ;(panel?.querySelector(`[data-session="${CHILD}"]`) as HTMLButtonElement).click()
    await settle()

    patchChat(CHILD, (state) => ({ ...state, status: "busy" }))
    await settle()

    const sendButton = root.querySelector('button.start-send[aria-label="Send"]') as HTMLButtonElement
    expect(sendButton).not.toBeNull()
    expect(sendButton.disabled).toBe(true)
    expect(root.querySelector(".start-blocked")?.textContent).toContain("working")
    // L'arrêt reste possible : refuser d'écrire n'est pas refuser d'arrêter.
    expect(root.querySelector('button.start-send[aria-label="Stop"]')).not.toBeNull()

    await send(root, "should not pass")
    expect(vi.mocked(sendPrompt)).not.toHaveBeenCalled()

    dispose()
    releaseChat()
  })

  test("AC-4 : chaque ligne lit son propre statut ; une mise à jour n'en touche pas une autre", async () => {
    const { root, dispose } = mountThread()
    await settle()
    const panel = await openPanel(root)

    expect(panel?.querySelector(`[data-session="${CHILD}"]`)?.getAttribute("data-status")).toBe("idle")
    expect(panel?.querySelector(`[data-session="${OTHER}"]`)?.getAttribute("data-status")).toBe("idle")

    patchChat(OTHER, (state) => ({ ...state, status: "busy" }))
    await settle()
    expect(panel?.querySelector(`[data-session="${OTHER}"]`)?.getAttribute("data-status")).toBe("busy")
    expect(panel?.querySelector(`[data-session="${CHILD}"]`)?.getAttribute("data-status")).toBe("idle")

    // Une permission en attente est un blocage, pas du travail : l'état le dit.
    patchChat(OTHER, (state) => ({
      ...state,
      permissions: [{ id: "p1", sessionID: OTHER, permission: "bash", patterns: ["npm test"], always: [] }],
    }))
    await settle()
    expect(panel?.querySelector(`[data-session="${OTHER}"]`)?.getAttribute("data-status")).toBe("blocked")
    expect(panel?.querySelector(`[data-session="${CHILD}"]`)?.getAttribute("data-status")).toBe("idle")

    dispose()
    releaseChat()
  })

  test("AC-7 : aucun message de deux sessions ne coexiste dans le fil", async () => {
    const { root, dispose } = mountThread()
    await settle()
    const panel = await openPanel(root)

    ;(panel?.querySelector(`[data-session="${CHILD}"]`) as HTMLButtonElement).click()
    await settle()
    const first = root.querySelector(".thread-body")?.textContent ?? ""
    expect(first).toContain("child answer")
    expect(first).not.toContain("second child only")
    expect(first).not.toContain("root answer")

    ;(panel?.querySelector(`[data-session="${OTHER}"]`) as HTMLButtonElement).click()
    await settle()
    const second = root.querySelector(".thread-body")?.textContent ?? ""
    expect(second).toContain("second child only")
    expect(second).not.toContain("child answer")
    expect(second).not.toContain("root answer")

    dispose()
    releaseChat()
  })

  test("AC-8 : la copie ne montre aucun mot interne, et une ligne tient un budget d'une rangée", async () => {
    const { root, dispose } = mountThread()
    await settle()
    const panel = await openPanel(root)
    const text = panel?.textContent ?? ""

    for (const internal of ["parentID", "subtask", "step-start", "step-finish"]) {
      expect(text).not.toContain(internal)
    }

    const css = readFileSync(resolve(process.cwd(), "src/screens/thread/thread.css"), "utf8")
    const measures = readFileSync(resolve(process.cwd(), "src/ui/measures.css"), "utf8")
    /** Le corps d'une règle, ancré en début de ligne : `.agent-row {` n'attrape pas `.agent-row:hover`. */
    const rule = (selector: string) => {
      const start = css.indexOf(`\n${selector} {`)
      if (start < 0) throw new Error(`règle absente du CSS : ${selector}`)
      const open = css.indexOf("{", start)
      const close = css.indexOf("}", open)
      return css.slice(open, close)
    }
    // La ligne garde la hauteur de rangée du rail, et son indentation vient d'un jeton d'espace.
    expect(rule(".agent-row")).toContain("min-height: var(--row-h)")
    expect(rule(".subagent-row")).toContain("var(--sub-depth")
    expect(measures).toContain("--row-h: 40px;")
    // Plafond de densité : une rangée ne fait pas deux lignes de texte. 40 px pour `--fs-base` 14 px
    // et `--lh-tight` 1.25 (17,5 px de ligne) laisse la marge nécessaire à l'indentation.
    expect(readFileSync(resolve(process.cwd(), "src/tokens.css"), "utf8")).toContain("--lh-tight: 1.25;")
    expect(Number.parseInt(/--row-h:\s*(\d+)px/.exec(measures)?.[1] ?? "0", 10)).toBeLessThanOrEqual(
      2 * 14 * 1.25 + 8,
    )

    dispose()
    releaseChat()
  })

  test("AC-6 : la carte rend un nœud par descendant, avec volume et sources seulement s'ils sont dérivables", async () => {
    clearSubagentHistory()
    const step = (id: string, tool: string, title: string) => ({
      kind: "step" as const,
      id,
      callID: id,
      tool,
      state: "executed" as const,
      title,
    })
    const history: Record<string, StreamMessage[]> = {
      [CHILD]: [
        {
          id: "c1",
          role: "assistant",
          tokens: { output: 1200, reasoning: 0 },
          parts: [step("s1", "read", "a.ts"), step("s2", "read", "a.ts"), step("s3", "grep", "b.ts")],
        },
      ],
      // Aucun jeton, aucune lecture : le nœud reste neutre, il n'invente pas un zéro.
      [GRAND]: [],
      [OTHER]: [],
    }
    vi.mocked(listStreamMessages).mockImplementation(async (id: string) => history[id] ?? [])

    const { root, dispose } = mountThread()
    await settle()
    const panel = await openPanel(root)
    ;(panel?.querySelector('.agents-tab[aria-label="Map"]') as HTMLButtonElement).click()
    await settle()
    await settle()

    const map = root.querySelector(".subagents-map")
    expect(map).not.toBeNull()
    const nodes = [...(map?.querySelectorAll("[data-session]") ?? [])]
    expect(nodes.map((node) => node.getAttribute("data-session"))).toEqual([CHILD, GRAND, OTHER])
    // L'arête dit le parent réel du petit-enfant ; un frère d'un autre arbre n'a aucun nœud.
    expect(map?.querySelector(`[data-session="${GRAND}"]`)?.getAttribute("data-parent")).toBe(CHILD)
    expect(map?.querySelector(`[data-session="${STRANGER}"]`)).toBeNull()

    const child = map?.querySelector(`[data-session="${CHILD}"]`)
    expect(child?.querySelector(".map-context")?.textContent).toBe("1.2k context")
    expect([...(child?.querySelectorAll(".map-source") ?? [])].map((node) => node.textContent)).toEqual(["a.ts", "b.ts"])
    // Rien n'est encore lu pour ce nœud : aucune source, aucun volume — pas de « 0 ».
    expect(map?.querySelector(`[data-session="${GRAND}"] .map-context`)).toBeNull()
    expect(map?.querySelector(`[data-session="${GRAND}"] .map-source`)).toBeNull()

    // Le clic d'un nœud est celui de la liste : il ouvre le fil de l'enfant dans le Thread principal.
    ;(child as HTMLButtonElement).click()
    await settle()
    expect((root.querySelector(".thread") as HTMLElement).getAttribute("data-session")).toBe(CHILD)
    expect(root.querySelector(".thread-crumb-current")?.textContent).toContain("qa")

    dispose()
    releaseChat()
  })

  test("AC-6 : la bascule List / Map ne change pas de session et ne relit pas le fil affiché", async () => {
    clearSubagentHistory()
    const { root, dispose } = mountThread()
    await settle()
    const turns = root.querySelectorAll(".thread-body .turn").length
    const panel = await openPanel(root)
    vi.mocked(listStreamMessages).mockClear()

    ;(panel?.querySelector('.agents-tab[aria-label="Map"]') as HTMLButtonElement).click()
    await settle()

    expect(root.querySelector(".subagents-map")).not.toBeNull()
    expect(root.querySelector(".agents-list")).toBeNull()
    expect((root.querySelector(".thread") as HTMLElement).getAttribute("data-session")).toBe(ROOT)
    expect(root.querySelectorAll(".thread-body .turn").length).toBe(turns)
    // Seuls les nœuds lisent leur fil : la session affichée, elle, n'est pas rechargée.
    expect(vi.mocked(listStreamMessages).mock.calls.some((call) => call[0] === ROOT)).toBe(false)

    ;(panel?.querySelector('.agents-tab[aria-label="List"]') as HTMLButtonElement).click()
    await settle()
    expect(root.querySelector(".agents-list")).not.toBeNull()
    expect(root.querySelector(".subagents-map")).toBeNull()
    expect((root.querySelector(".thread") as HTMLElement).getAttribute("data-session")).toBe(ROOT)

    dispose()
    releaseChat()
  })
})
