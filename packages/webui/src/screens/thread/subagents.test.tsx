import { beforeAll, beforeEach, describe, expect, test, vi } from "vitest"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { createSignal } from "solid-js"
import { render } from "solid-js/web"
import { Thread } from "./Thread"
import { SubagentList } from "./parts/SubagentList"
import { chatState, hydrateChat, patchChat, releaseChat } from "../../shell/live"
import { listChildSessions, listStreamMessages, sendPrompt } from "../../transport/session"
import { listPermissions, listQuestions } from "../../transport/interactions"
import { listAgents } from "../../transport/agents"
import type { AgentSession } from "../../domain/agents"

import { keepRows, subagentRows } from "../../domain/subagents"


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
vi.mock("../../transport/agents", () => ({
  listAgents: vi.fn(() => Promise.resolve([])),
  // `D-0031` : la rangée lit l'annuaire des couleurs au montage — un double incomplet ferait jeter.
  listAgentColors: vi.fn(() => Promise.resolve([])),
}))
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

/**
 * Le corps **visible** : depuis `D-0027`, la racine reste montée et masquée sous l'enfant. Une lecture
 * de texte doit viser celui qui est affiché, pas le premier du document.
 */
const visibleBody = (root: HTMLElement) =>
  [...root.querySelectorAll(".thread-body")].find((node) => (node as HTMLElement).style.display !== "none") as
    | HTMLElement
    | undefined

/**
 * Le texte **visible** d'un sous-arbre : jsdom n'implémente pas `innerText`, donc on marche le DOM en
 * écartant ce qui est déjà masqué (`hidden`, `aria-hidden`, `display: none`) — c'est la même règle que
 * le rendu, appliquée sans feuille de style.
 */
function visibleText(root: HTMLElement): string {
  let out = ""
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      out += node.textContent ?? ""
      return
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return
    const element = node as HTMLElement
    if (element.hidden || element.getAttribute("aria-hidden") === "true" || element.style.display === "none") return
    for (const child of element.childNodes) walk(child)
  }
  walk(root)
  return out
}

/** Le corps défilant, avec une position **réelle** : jsdom n'en calcule aucune et un corps masqué rend 0. */
function stubScroll(body: HTMLElement, initial = 0) {
  let value = initial
  Object.defineProperty(body, "scrollTop", {
    configurable: true,
    get: () => (body.style.display === "none" ? 0 : value),
    set: (next: number) => {
      if (body.style.display !== "none") value = next
    },
  })
  return {
    get value() {
      return value
    },
    set: (next: number) => {
      value = next
    },
    /** Simule la perte de position d'un conteneur passé en `display: none`. */
    force: (next: number) => {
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
    vi.mocked(listPermissions).mockResolvedValue([])
    vi.mocked(listQuestions).mockResolvedValue([])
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

  test("D-0027 QA : l'entrée Sub-agents apparaît avec des enfants déjà présents, et un clic ouvre la feuille", async () => {
    const { root, dispose } = mountThread()
    await settle()
    await settle()

    // Le bouton vit dans l'en-tête, pas dans un panneau : c'est l'entrée de l'écran.
    const toggle = root.querySelector(".thread-agent-toggle") as HTMLButtonElement | null
    expect(toggle).not.toBeNull()
    expect(toggle?.textContent).toContain("Sub-agents")
    expect(toggle?.textContent).toContain("3")
    expect(root.querySelector(".agents-panel")).toBeNull()

    toggle?.click()
    await settle()

    expect(root.querySelector(".agents-panel")).not.toBeNull()
    expect(root.querySelector(".agents-panel")?.textContent).toContain("Verify the restored data")

    dispose()
    releaseChat()
  })

  test("D-0027 QA : un enfant né pendant le tour révèle l'entrée, même feuille fermée", async () => {
    // La session est montée **sans** enfant : c'est la condition du cycle mort constaté en QA.
    vi.mocked(listChildSessions).mockResolvedValue([])
    const { root, dispose } = mountThread()
    await settle()
    expect(root.querySelector(".thread-agent-toggle")).toBeNull()

    // Le tour commence ; un enfant naît ensuite. Le passage à `busy` déclenche une relecture immédiate.
    vi.mocked(listChildSessions).mockResolvedValue([session(CHILD, ROOT, "qa", "Verify the restored data")])
    patchChat(ROOT, (state) => ({ ...state, status: "busy" }))
    await settle()
    await settle()

    const toggle = root.querySelector(".thread-agent-toggle") as HTMLButtonElement | null
    expect(toggle).not.toBeNull()
    expect(toggle?.textContent).toContain("1")
    expect(root.querySelector(".agents-panel")).toBeNull()

    dispose()
    releaseChat()
  })

  test("D-0027 QA : au repos et feuille fermée, aucun sondage ne tourne", async () => {
    const { root, dispose } = mountThread()
    await settle()
    await settle()
    vi.mocked(listChildSessions).mockClear()

    vi.useFakeTimers()
    try {
      await vi.advanceTimersByTimeAsync(12_000)
      expect(vi.mocked(listChildSessions)).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }

    expect(root.querySelector(".agents-panel")).toBeNull()
    dispose()
    releaseChat()
  })

  test("D-0027 QA : pendant un tour, l'intervalle de 4 s relit la liste et révèle un enfant tardif", async () => {
    vi.mocked(listChildSessions).mockResolvedValue([])
    const { root, dispose } = mountThread()
    await settle()
    expect(root.querySelector(".thread-agent-toggle")).toBeNull()

    vi.useFakeTimers()
    try {
      patchChat(ROOT, (state) => ({ ...state, status: "busy" }))
      // Relecture immédiate : encore aucun enfant.
      await vi.advanceTimersByTimeAsync(0)
      expect(root.querySelector(".thread-agent-toggle")).toBeNull()

      // L'enfant naît après la relecture immédiate : seule l'intervalle de 4 s peut le voir.
      vi.mocked(listChildSessions).mockResolvedValue([session(CHILD, ROOT, "qa", "Born late")])
      await vi.advanceTimersByTimeAsync(4_000)

      expect(root.querySelector(".thread-agent-toggle")).not.toBeNull()
      expect(root.querySelector(".thread-agent-toggle")?.textContent).toContain("1")
    } finally {
      vi.useRealTimers()
    }

  dispose()
  releaseChat()
})

  test("AC-1 : la feuille liste les descendants, indentés par profondeur", async () => {
  const { root, dispose } = mountThread()
  await settle()

  // Au repos, aucune feuille : l'action n'est pas un panneau permanent.
    expect(root.querySelector(".agents-panel")).toBeNull()
    const panel = await openPanel(root)

    const rows = [...(panel?.querySelectorAll("[data-session]") ?? [])] as HTMLElement[]
    expect(rows.map((row) => row.getAttribute("data-session"))).toEqual([CHILD, GRAND, OTHER])
    expect(rows.map((row) => row.getAttribute("data-depth"))).toEqual(["0", "1", "0"])
    // Les trois informations d'une rangée : agent, description courte, statut.
    expect(rows[0].querySelector(".agent-name")?.textContent).toBe("qa")
    expect(rows[0].querySelector(".agent-task")?.textContent).toBe("Verify the restored data")
    expect(rows[0].getAttribute("data-status")).toBe("idle")
    // Un statut au repos ne s'écrit pas : pas de mot parasite dans la ligne.
    expect(rows[0].querySelector(".agent-state")).toBeNull()
    // L'indentation est la profondeur, portée par la ligne (pas par une imbrication de listes).
    expect(rows.map((row) => row.style.getPropertyValue("--sub-depth"))).toEqual(["0", "1", "0"])
    const css = readFileSync(resolve(process.cwd(), "src/screens/thread/thread.css"), "utf8")
    expect(css).toContain("padding-left: calc(var(--space-3) + var(--sub-depth, 0) * var(--space-5))")
    // Le frère d'un autre arbre n'est pas un descendant de la racine affichée.
    expect(panel?.querySelector(`[data-session="${STRANGER}"]`)).toBeNull()
    // Une seule liste aplatie : la profondeur est une donnée de la ligne, pas une imbrication.
    expect(panel?.querySelectorAll("ul.agents-list").length).toBe(1)
    expect(panel?.querySelectorAll("ul ul").length).toBe(0)

    dispose()
    releaseChat()
  })

  test("CHILD-THREAD-EMPTY : un enfant froid affiche son historique dès la première ouverture", async () => {
    const COLD = "ses_cold"
    vi.mocked(listChildSessions).mockResolvedValue([session(COLD, ROOT, "qa", "Cold child")])
    vi.mocked(listStreamMessages).mockImplementation(async (id: string) =>
      id === COLD
        ? [
            {
              id: "cold1",
              role: "assistant" as const,
              parts: [{ kind: "text" as const, id: "coldt", text: "cold answer" }],
            },
          ]
        : [],
    )

    const { root, dispose } = mountThread()
    await settle()
    const panel = await openPanel(root)
    ;(panel?.querySelector(`[data-session="${COLD}"]`) as HTMLButtonElement).click()
    await settle()
    await settle()

    expect(visibleBody(root)?.textContent).toContain("cold answer")
    expect(visibleBody(root)?.textContent).not.toContain("Nothing here yet")
    expect(vi.mocked(listStreamMessages).mock.calls.some((call) => call[0] === COLD)).toBe(true)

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
    // Le contenu **visible** est celui de l'enfant ; le corps du parent reste monté mais masqué.
    expect(visibleBody(root)?.textContent).toContain("child answer")
    expect(visibleBody(root)?.textContent).not.toContain("root answer")
    expect(root.querySelectorAll(".thread-body").length).toBe(2)

    dispose()
    releaseChat()
  })

  test("AC-2 : le fil d'Ariane est hors du corps, cliquable et au-dessus dans l'empilement", async () => {
    const { root, dispose } = mountThread()
    await settle()
    const panel = await openPanel(root)
    ;(panel?.querySelector(`[data-session="${CHILD}"]`) as HTMLButtonElement).click()
    await settle()

    const crumb = root.querySelector(".thread-crumb") as HTMLElement | null
    const back = crumb?.querySelector(".thread-crumb-back") as HTMLButtonElement | null
    expect(back).not.toBeNull()
    expect(back?.disabled).toBe(false)
    // Il n'est pas dans la zone qui défile : aucun texte du corps ne peut le recouvrir par le flux.
    expect(back?.closest(".thread-stage")).toBeNull()
    expect(crumb?.parentElement?.classList.contains("thread-top")).toBe(true)
    const stage = root.querySelector(".thread-stage") as HTMLElement
    const top = root.querySelector(".thread-top") as HTMLElement
    expect(top.compareDocumentPosition(stage) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

    // L'empilement déclaré place l'en-tête/fil d'Ariane au-dessus du corps (QA : clic refusé).
    const css = readFileSync(resolve(process.cwd(), "src/screens/thread/thread.css"), "utf8")
    const zIndex = (selector: string) => {
      const start = css.indexOf(`\n${selector} {`)
      if (start < 0) throw new Error(`règle absente : ${selector}`)
      const open = css.indexOf("{", start)
      const close = css.indexOf("}", open)
      return Number(/z-index:\s*(\d+)/.exec(css.slice(open, close))?.[1] ?? 0)
    }
    expect(zIndex(".thread-top")).toBeGreaterThan(zIndex(".thread-stage"))

    // Le geste réel remonte au parent.
    ;(back as HTMLButtonElement).click()
    await settle()
    expect((root.querySelector(".thread") as HTMLElement).getAttribute("data-session")).toBe(ROOT)

    dispose()
    releaseChat()
  })

  test("AC-2 : le retour au parent garde les mêmes nœuds .turn et restaure son défilement", async () => {
    hydrateChat(ROOT, [
      { id: "r1", role: "user", parts: [{ kind: "text", id: "rq1", text: "root question" }] },
      { id: "r2", role: "assistant", parts: [{ kind: "text", id: "ra2", text: "root answer" }] },
    ])
    const { root, dispose } = mountThread()
    await settle()
    const rootBody = root.querySelector(".thread-body") as HTMLElement
    // Un fil qui **déborde** : sans ça, la QA a raison, la position 0 est indistinguable d'une
    // restauration. jsdom ne calcule pas de mise en page : on pose les mesures réelles du conteneur.
    Object.defineProperty(rootBody, "scrollHeight", { configurable: true, value: 2_000 })
    Object.defineProperty(rootBody, "clientHeight", { configurable: true, value: 600 })
    const scroll = stubScroll(rootBody, 321)
    // Le fil est ouvert sur son contenu : on relâche le suivi (`sticky`) par un geste de défilement
    // réel. Sans cela, un collage planifié par `TurnWindow` peut écrire `scrollHeight` (2000) avant
    // l'ouverture et rendre le test dépendant de l'ordre des frames.
    rootBody.dispatchEvent(new Event("scroll"))
    await settle()
    expect(scroll.value).toBe(321)
    const before = [...rootBody.querySelectorAll(".turn")]
    expect(before.length).toBe(2)
    vi.mocked(listStreamMessages).mockClear()

    const panel = await openPanel(root)
    ;(panel?.querySelector(`[data-session="${CHILD}"]`) as HTMLButtonElement).click()
    await settle()

    // Le parent est masqué, pas démonté : on simule ce que fait le navigateur à un conteneur caché —
    // il perd sa position. Sans la restitution de `ThreadBody`, la valeur resterait 0 au retour.
    expect(rootBody.style.display).toBe("none")
    // Simule la perte de position du navigateur sur un conteneur caché : sans la restitution de
    // `ThreadBody`, la valeur resterait 0 au retour.
    scroll.force(0)
    const childBody = visibleBody(root)
    expect(childBody?.isSameNode(rootBody)).toBe(false)
    // Une position sur l'enfant ne doit pas contaminer le parent.
    if (childBody) childBody.scrollTop = 999

    ;(root.querySelector(".thread-crumb-back") as HTMLButtonElement).click()
    await settle()

    expect((root.querySelector(".thread") as HTMLElement).getAttribute("data-session")).toBe(ROOT)
    expect(rootBody.style.display).toBe("")
    // Le premier corps redevient celui de la racine : c'est le **même** élément.
    expect(rootBody.isSameNode(root.querySelector(".thread-body"))).toBe(true)

    const after = [...rootBody.querySelectorAll(".turn")]
    expect(after.length).toBe(2)
    // Identité DOM : les mêmes nœuds, jamais recréés (AC-2d).
    expect(after.every((node, index) => node.isSameNode(before[index]))).toBe(true)
    // Restauration réelle : le test échoue si l'effet de `ThreadBody` est retiré.
    expect(scroll.value).toBe(321)
    // Aucune relecture REST : le store par session suffit, et le retour ne rejoue pas l'historique.
    expect(vi.mocked(listStreamMessages)).not.toHaveBeenCalled()

    dispose()
    releaseChat()
  })

  test("AC-2 : l'ouverture depuis la liste capture le défilement avant masquage (F-33)", async () => {
    const { root, dispose } = mountThread()
    await settle()
    const rootBody = root.querySelector(".thread-body") as HTMLElement
    Object.defineProperty(rootBody, "scrollHeight", { configurable: true, value: 2_000 })
    Object.defineProperty(rootBody, "clientHeight", { configurable: true, value: 600 })
    // Aucun geste `scroll` avant l'ouverture : la valeur ne peut venir que de la capture de `Thread`.
    const scroll = stubScroll(rootBody, 321)
    const before = [...rootBody.querySelectorAll(".turn")]
    expect(before.length).toBe(2)
    vi.mocked(listStreamMessages).mockClear()

    const panel = await openPanel(root)
    const row = panel?.querySelector(`.subagent-list [data-session="${CHILD}"]`) as HTMLButtonElement
    expect(row).not.toBeNull()
    row.click()
    await settle()

    // Le stub perd la position dès `display: none` ; un `scroll` tardif ne doit plus faire foi.
    expect(rootBody.style.display).toBe("none")
    scroll.force(0)
    rootBody.dispatchEvent(new Event("scroll"))
    ;(root.querySelector(".thread-crumb-back") as HTMLButtonElement).click()
    await settle()

    expect((root.querySelector(".thread") as HTMLElement).getAttribute("data-session")).toBe(ROOT)
    const after = [...rootBody.querySelectorAll(".turn")]
    expect(after.every((node, index) => node.isSameNode(before[index]))).toBe(true)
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

    // L'agent de la session enfant est celui du nœud (`qa` dans la fixture), pas le défaut `build` :
    // sans cette graine, le serveur réécrivait l'agent de la session (dérive constatée en QA).
    const titleBefore = root.querySelector(".thread-title")?.textContent
    expect(titleBefore).toContain("qa")
    expect(titleBefore).not.toContain("build")

    await send(root, "hello child")

    expect(vi.mocked(sendPrompt)).toHaveBeenCalledTimes(1)
    expect(vi.mocked(sendPrompt).mock.calls[0][0]).toBe(CHILD)
    expect(vi.mocked(sendPrompt).mock.calls[0][2]).toMatchObject({ agent: "qa" })
    // L'envoi ne déplace pas le libellé de la session enfant.
    expect(root.querySelector(".thread-title")?.textContent).toBe(titleBefore)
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

    expect(visibleBody(root)?.textContent).toContain("hello child")
    expect(chatState(ROOT).messages.c3).toBeUndefined()
    // Un seul compositeur : celui du Thread, pas un second dans la feuille.
    expect(root.querySelectorAll(".start").length).toBe(1)

    dispose()
    releaseChat()
  })

  test("D-0027 SA3 : le brouillon et l'agent du fil enfant survivent aux trames, puis l'envoi porte l'agent enfant", async () => {
    const { root, dispose } = mountThread()
    await settle()
    const panel = await openPanel(root)
    ;(panel?.querySelector(`[data-session="${CHILD}"]`) as HTMLButtonElement).click()
    await settle()

    const field = root.querySelector(".start-input") as HTMLElement
    field.textContent = "draft child"
    field.dispatchEvent(new Event("input", { bubbles: true }))
    await settle()
    expect(root.querySelector(".start-chip")?.textContent).toContain("qa")

    // Une trame de flux : statut + jeton. Avant le correctif, `sessionSeed` était un objet neuf à
    // chaque projection, l'effet rappelait `applySession` → `reset()` et la saisie disparaissait.
    patchChat(CHILD, (state) => ({
      ...state,
      status: "busy",
      order: [...state.order, "cstream"],
      messages: {
        ...state.messages,
        cstream: {
          id: "cstream",
          role: "assistant",
          tokens: { output: 42, reasoning: 0 },
          parts: [{ kind: "text", id: "cstreamt", text: "streaming" }],
        },
      },
    }))
    await settle()

    expect(field.textContent).toBe("draft child")
    expect(root.querySelector(".start-chip")?.textContent).toContain("qa")

    // L'envoi garde la saisie et l'agent de la session enfant.
    patchChat(CHILD, (state) => ({ ...state, status: "idle" }))
    await settle()
    field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }))
    await settle()

    expect(vi.mocked(sendPrompt)).toHaveBeenCalledTimes(1)
    const [sessionID, , options] = vi.mocked(sendPrompt).mock.calls[0]
    expect(sessionID).toBe(CHILD)
    expect(options).toMatchObject({ agent: "qa" })

    dispose()
    releaseChat()
  })

  test("D-0027 SA3 : chaque session reprend son agent au changement, sans l'écraser par une trame", async () => {
    hydrateChat(ROOT, [
      { id: "r1", role: "user", agent: "general", parts: [{ kind: "text", id: "rq1", text: "root question" }] },
      { id: "r2", role: "assistant", parts: [{ kind: "text", id: "ra2", text: "root answer" }] },
    ])
    const { root, dispose } = mountThread()
    await settle()
    expect(root.querySelector(".start-chip")?.textContent).toContain("general")

    const panel = await openPanel(root)
    ;(panel?.querySelector(`[data-session="${CHILD}"]`) as HTMLButtonElement).click()
    await settle()
    expect(root.querySelector(".start-chip")?.textContent).toContain("qa")

    // Une trame de l'enfant ne réapplique pas la graine (le brouillon reste).
    const field = root.querySelector(".start-input") as HTMLElement
    field.textContent = "child only"
    field.dispatchEvent(new Event("input", { bubbles: true }))
    patchChat(CHILD, (state) => ({ ...state, status: "busy" }))
    await settle()
    expect(field.textContent).toBe("child only")
    expect(root.querySelector(".start-chip")?.textContent).toContain("qa")

    ;(root.querySelector(".thread-crumb-back") as HTMLButtonElement).click()
    await settle()
    expect(root.querySelector(".start-chip")?.textContent).toContain("general")

    ;(panel?.querySelector(`[data-session="${CHILD}"]`) as HTMLButtonElement).click()
    await settle()
    expect(root.querySelector(".start-chip")?.textContent).toContain("qa")

    dispose()
    releaseChat()
  })

  test("D-0027 SA4 / F-23 : une session sans graine ne garde pas le brouillon précédent", async () => {
    // La racine n'a ni agent ni modèle : sa graine est vide, donc l'ancien code ne resetait pas.
    hydrateChat(ROOT, [{ id: "rns1", role: "user", parts: [{ kind: "text", id: "rns1t", text: "root no seed" }] }])
    const { root, dispose } = mountThread()
    await settle()
    const panel = await openPanel(root)
    ;(panel?.querySelector(`[data-session="${CHILD}"]`) as HTMLButtonElement).click()
    await settle()

    const field = root.querySelector(".start-input") as HTMLElement
    field.textContent = "draft-a"
    field.dispatchEvent(new Event("input", { bubbles: true }))
    await settle()
    expect(field.textContent).toBe("draft-a")

    ;(root.querySelector(".thread-crumb-back") as HTMLButtonElement).click()
    await settle()

    // Aucun report : champ vide, agent de la racine (pas celui de l'enfant), aucune pièce jointe.
    expect(field.textContent).toBe("")
    expect(root.querySelector(".start-chip")?.textContent).not.toContain("qa")
    expect(root.querySelectorAll(".start-attach").length).toBe(0)

    // Retour à l'enfant : le brouillon du parent n'a pas fui non plus (reset, jamais copie croisée).
    ;(panel?.querySelector(`[data-session="${CHILD}"]`) as HTMLButtonElement).click()
    await settle()
    expect(field.textContent).not.toBe("draft-a")

    dispose()
    releaseChat()
  })

  test("D-0027 SA4 / F-26 : le choix du picker survit aux trames et part dans le payload", async () => {
    vi.mocked(listAgents).mockResolvedValue([
      { name: "qa", description: "", mode: "primary" },
      { name: "build", description: "", mode: "primary" },
      { name: "general", description: "", mode: "primary" },
    ])
    hydrateChat(ROOT, [
      { id: "rpick", role: "user", agent: "general", parts: [{ kind: "text", id: "rpickt", text: "root" }] },
    ])
    // `withHistory` peut placer l'historique avant les messages déjà connus : on ajoute explicitement
    // le dernier prompt utilisateur en fin d'ordre pour que la graine racine soit bien `general`.
    patchChat(ROOT, (state) => ({
      ...state,
      order: [...state.order, "rpick2"],
      messages: {
        ...state.messages,
        rpick2: {
          id: "rpick2",
          role: "user",
          agent: "general",
          parts: [{ kind: "text", id: "rpick2t", text: "root latest" }],
        },
      },
    }))
    const { root, dispose } = mountThread()
    await settle()
    const panel = await openPanel(root)
    ;(panel?.querySelector(`[data-session="${CHILD}"]`) as HTMLButtonElement).click()
    await settle()

    const chip = root.querySelector(".start-chip") as HTMLButtonElement
    expect(chip.textContent).toContain("qa")
    chip.click()
    await settle()
    const build = [...root.querySelectorAll(".start-option")].find((option) =>
      option.textContent?.includes("build"),
    ) as HTMLButtonElement | undefined
    expect(build).toBeTruthy()
    ;(build as HTMLButtonElement).click()
    await settle()
    expect(chip.textContent).toContain("build")

    // Une trame ne réapplique pas la graine : le choix de l'utilisateur reste.
    patchChat(CHILD, (state) => ({ ...state, status: "busy" }))
    await settle()
    expect(chip.textContent).toContain("build")
    patchChat(CHILD, (state) => ({ ...state, status: "idle" }))
    await settle()

    await send(root, "chosen agent")
    expect(vi.mocked(sendPrompt).mock.calls[0][2]).toMatchObject({ agent: "build" })

    ;(root.querySelector(".thread-crumb-back") as HTMLButtonElement).click()
    await settle()
    expect((root.querySelector(".thread") as HTMLElement).getAttribute("data-session")).toBe(ROOT)
    const rootState = chatState(ROOT)
    const lastRootUser = rootState.order
      .map((id) => rootState.messages[id])
      .filter((message) => message?.role === "user")
      .at(-1)
    expect(lastRootUser?.agent).toBe("general")
    expect(root.querySelector(".start-chip")?.textContent).toContain("general")
    expect(root.querySelector(".start-chip")?.textContent).not.toContain("build")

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
    const first = visibleBody(root)?.textContent ?? ""
    expect(first).toContain("child answer")
    expect(first).not.toContain("second child only")
    expect(first).not.toContain("root answer")

    ;(panel?.querySelector(`[data-session="${OTHER}"]`) as HTMLButtonElement).click()
    await settle()
    const second = visibleBody(root)?.textContent ?? ""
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
    const text = visibleText(panel as HTMLElement)

    // `HIDDEN_TYPES` fait partie des jetons nommés par l'AC ; l'identifiant de session ne doit pas
    // servir de titre — il reste dans `data-session`, jamais dans le texte lu.
    for (const internal of ["parentID", "subtask", "HIDDEN_TYPES", "step-start", "step-finish"]) {
      expect(text).not.toContain(internal)
    }
    expect(text).not.toContain(CHILD)

    const css = readFileSync(resolve(process.cwd(), "src/screens/thread/thread.css"), "utf8")
    const measures = readFileSync(resolve(process.cwd(), "src/ui/measures.css"), "utf8")
    const tokens = readFileSync(resolve(process.cwd(), "src/tokens.css"), "utf8")
    /** Le corps d'une règle, ancré en début de ligne : `.agent-row {` n'attrape pas `.agent-row:hover`. */
    const rule = (selector: string) => {
      const start = css.indexOf(`\n${selector} {`)
      if (start < 0) throw new Error(`règle absente du CSS : ${selector}`)
      const open = css.indexOf("{", start)
      const close = css.indexOf("}", open)
      return css.slice(open, close)
    }
    // Une ligne par sous-agent : trois descendants, trois rangées, chacune un seul identifiant.
    expect(panel?.querySelectorAll(".agent-row[data-session]").length).toBe(3)
    expect(panel?.querySelectorAll(".agent-row").length).toBe(3)
    // La ligne garde la hauteur de rangée du rail, et son indentation vient d'un jeton d'espace.
    expect(rule(".agent-row")).toContain("min-height: var(--row-h)")
    expect(rule(".subagent-row")).toContain("var(--sub-depth")

    /**
     * `AC-8(b)` : une rangée ne dépasse pas **2 × line-height**. La mesure se dérive des jetons et de
     * la taille de police racine, sans constante ajoutée : `--row-h` contre `--fs-base × --lh-normal`.
     */
    const rem = Number.parseFloat(/--fs-base:\s*([\d.]+)rem/.exec(tokens)?.[1] ?? "0")
    const ratio = Number.parseFloat(/--lh-normal:\s*([\d.]+)/.exec(tokens)?.[1] ?? "0")
    const rootFont = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
    const rowHeight = Number.parseInt(/--row-h:\s*(\d+)px/.exec(measures)?.[1] ?? "0", 10)
    const lineHeight = rem * rootFont * ratio
    expect(lineHeight).toBeGreaterThan(0)
    expect(rowHeight).toBeGreaterThan(0)
    expect(rowHeight).toBeLessThanOrEqual(2 * lineHeight)

    dispose()
    releaseChat()
  })

  test("AC-6 : la carte rend un nœud par descendant, avec contexte et sources seulement s'ils sont dérivables", async () => {
    const step = (id: string, tool: string, title: string) => ({
      kind: "step" as const,
      id,
      callID: id,
      tool,
      state: "executed" as const,
      title,
    })
    // Contexte réel : `input + cache`, jamais la production (`output + reasoning` = 1 200, faux).
    hydrateChat(CHILD, [
      {
        id: "cctx1",
        role: "assistant",
        tokens: { output: 1000, reasoning: 200, input: 700, cacheRead: 100, cacheWrite: 0 },
        parts: [step("s1", "read", "a.ts"), step("s2", "read", "a.ts"), step("s3", "grep", "b.ts")],
      },
    ])

    const { root, dispose } = mountThread()
    await settle()
    const panel = await openPanel(root)
    ;(panel?.querySelector('.agents-tab[aria-label="Map"]') as HTMLButtonElement).click()
    await settle()
    await settle()

    const map = root.querySelector(".subagents-map")
    expect(map).not.toBeNull()
    // `D-0028` : un seul ancre racine, hors du compte des sous-agents.
    expect(map?.querySelectorAll(".map-root").length).toBe(1)
    expect(map?.querySelectorAll(".map-node").length).toBe(3)
    const nodes = [...(map?.querySelectorAll("[data-session]") ?? [])]
    expect(nodes.map((node) => node.getAttribute("data-session"))).toEqual([CHILD, GRAND, OTHER])
    // L'arête dit le parent réel du petit-enfant ; un frère d'un autre arbre n'a aucun nœud.
    expect(map?.querySelector(`[data-session="${GRAND}"]`)?.getAttribute("data-parent")).toBe(CHILD)
    expect(map?.querySelector(`[data-session="${STRANGER}"]`)).toBeNull()

    // Une arête **réelle** par couple parent→enfant : une `<line>` SVG, pas un `span` décoratif.
    const svg = map?.querySelector("svg.map-edges")
    expect(svg).not.toBeNull()
    // `D-0034` : deux familles d'arêtes. Cette assertion porte sur la **délégation** ; les arêtes de
    // récupération (`is-retrieval`) sont vérifiées dans `SubagentMap.test.tsx`.
    const edges = [...(map?.querySelectorAll("svg.map-edges polyline.map-edge:not(.is-retrieval)") ?? [])]
    expect(edges.map((edge) => [edge.getAttribute("data-from"), edge.getAttribute("data-to")])).toEqual([
      [ROOT, CHILD],
      [CHILD, GRAND],
      [ROOT, OTHER],
    ])
    expect(edges.length).toBe(3)
    // Chaque coordonnée est finie : en jsdom le repli est déterministe, pas un `NaN`.
    for (const edge of edges) {
      for (const attribute of ["x1", "y1", "x2", "y2"]) {
        expect(Number.isFinite(Number(edge.getAttribute(attribute)))).toBe(true)
      }
    }
    // Deux nœuds sans relation n'ont pas d'arête (seuls les couples parent→enfant en ont une).
    expect(
      edges.some(
        (edge) => edge.getAttribute("data-from") === CHILD && edge.getAttribute("data-to") === OTHER,
      ),
    ).toBe(false)

    const child = map?.querySelector(`[data-session="${CHILD}"]`)
    expect(child?.querySelector(".map-context")?.textContent).toBe("800 context")
    expect(child?.querySelector(".map-context")?.textContent).not.toContain("1.2k")
    expect([...(child?.querySelectorAll(".map-source") ?? [])].map((node) => node.textContent)).toEqual(["a.ts", "b.ts"])
    // Rien n'est encore lu pour ce nœud : aucune source, aucun volume — pas de « 0 ».
    expect(map?.querySelector(`[data-session="${GRAND}"] .map-context`)).toBeNull()
    expect(map?.querySelector(`[data-session="${GRAND}"] .map-source`)).toBeNull()

    // `F-02` : la carte lit le **store partagé**, pas un second lecteur — aucune route pour ces fils.
    expect(vi.mocked(listStreamMessages).mock.calls.some((call) => [CHILD, GRAND, OTHER].includes(call[0]))).toBe(false)

    // Le clic d'un nœud est celui de la liste : il ouvre le fil de l'enfant dans le Thread principal.
    ;(child as HTMLButtonElement).click()
    await settle()
    expect((root.querySelector(".thread") as HTMLElement).getAttribute("data-session")).toBe(CHILD)
    expect(root.querySelector(".thread-crumb-current")?.textContent).toContain("qa")

    dispose()
    releaseChat()
  })

  test("F-02 : un enfant non hydraté est chargé dans le store partagé, sans cache parallèle", async () => {
    const LAZY = "ses_lazy"
    vi.mocked(listChildSessions).mockResolvedValue([session(LAZY, ROOT, "lazy", "Lazy child")])
    vi.mocked(listStreamMessages).mockResolvedValue([
      {
        id: "l1",
        role: "assistant",
        tokens: { output: 50, reasoning: 0, input: 500 },
        parts: [{ kind: "step", id: "ls1", callID: "ls1", tool: "read", state: "executed", title: "lazy.ts" }],
      },
    ])

    const { root, dispose } = mountThread()
    await settle()
    const panel = await openPanel(root)
    ;(panel?.querySelector('.agents-tab[aria-label="Map"]') as HTMLButtonElement).click()
    await settle()
    await settle()

    expect(vi.mocked(listStreamMessages).mock.calls.some((call) => call[0] === LAZY)).toBe(true)
    // La carte a hydraté `chatState`, le même store que le fil — pas un cache de module.
    expect(chatState(LAZY).order.length).toBe(1)
    expect(root.querySelector(`[data-session="${LAZY}"] .map-context`)?.textContent).toBe("500 context")
    expect(root.querySelector(`[data-session="${LAZY}"] .map-source`)?.textContent).toBe("lazy.ts")

    dispose()
    releaseChat()
  })

  test("F-05 : une mise à jour d'un enfant ne remplace pas le nœud DOM d'un autre", async () => {
    const make = (id: string, title: string) => ({ id, agent: id, title, created: 0, children: [] })
    const [rows, setRows] = createSignal(keepRows([], subagentRows([make("a", "A"), make("b", "B")])))

    const root = document.createElement("div")
    document.body.appendChild(root)
    const dispose = render(() => <SubagentList rows={rows()} onOpen={() => undefined} />, root)
    await settle()

    const first = root.querySelector('[data-session="a"]') as HTMLElement
    const second = root.querySelector('[data-session="b"]') as HTMLElement
    expect(first).not.toBeNull()
    expect(second).not.toBeNull()

    // L'enfant B change : la liste est recomposée avec des objets neufs, `keepRows` garde l'ancien A.
    setRows(keepRows(rows(), subagentRows([make("a", "A"), make("b", "B2")])))
    await settle()

    expect(root.querySelector('[data-session="a"]')?.isSameNode(first)).toBe(true)
    expect(root.querySelector('[data-session="b"]')?.isSameNode(second)).toBe(false)
    expect(root.querySelector('[data-session="b"]')?.textContent).toContain("B2")

    dispose()
    root.remove()
    releaseChat()
  })

  test("F-06 : un enfant déjà bloqué s'affiche blocked avant toute trame", async () => {
    vi.mocked(listPermissions).mockResolvedValue([
      { id: "p1", sessionID: CHILD, permission: "bash", patterns: ["npm test"], always: [] },
    ])

    const { root, dispose } = mountThread()
    await settle()
    const panel = await openPanel(root)
    await settle()
    await settle()

    expect(panel?.querySelector(`[data-session="${CHILD}"]`)?.getAttribute("data-status")).toBe("blocked")
    expect(panel?.querySelector(`[data-session="${OTHER}"]`)?.getAttribute("data-status")).toBe("idle")

    dispose()
    releaseChat()
  })

  test("R3 : la profondeur 2 est indentée en liste et reliée à son parent réel en carte", async () => {
    // Chaîne ROOT → D0 → D1 → D2 : la profondeur 2 est celle du petit-enfant, jamais observée jusqu'ici.
    const D0 = "ses_r3_a"
    const D1 = "ses_r3_ab"
    const D2 = "ses_r3_abc"
    vi.mocked(listChildSessions).mockResolvedValue([
      session(D0, ROOT, "qa", "Depth one"),
      session(D1, D0, "qa", "Depth two"),
      session(D2, D1, "qa", "Depth three"),
    ])

    const { root, dispose } = mountThread()
    await settle()
    const panel = await openPanel(root)

    // (a) Liste : trois rangées, `data-depth` et `--sub-depth` = 0, 1, 2.
    const rows = [...(panel?.querySelectorAll(".agents-list [data-session]") ?? [])] as HTMLElement[]
    expect(rows.map((row) => row.getAttribute("data-session"))).toEqual([D0, D1, D2])
    expect(rows.map((row) => row.getAttribute("data-depth"))).toEqual(["0", "1", "2"])
    expect(rows.map((row) => row.style.getPropertyValue("--sub-depth"))).toEqual(["0", "1", "2"])

    // (b) Carte : le petit-enfant porte `--sub-depth: 2` et son arête part de son **parent réel**,
    // pas de la racine — l'accrocher à la racine inventerait une délégation directe.
    ;(panel?.querySelector('.agents-tab[aria-label="Map"]') as HTMLButtonElement).click()
    await settle()
    await settle()

    const map = root.querySelector(".subagents-map")
    expect(map).not.toBeNull()
    const grand = map?.querySelector(`[data-session="${D2}"]`) as HTMLElement | null
    expect(grand).not.toBeNull()
    expect(grand?.classList.contains("map-node")).toBe(true)
    expect(grand?.getAttribute("data-depth")).toBe("2")
    expect(grand?.style.getPropertyValue("--sub-depth")).toBe("2")

    const edges = [...(map?.querySelectorAll("polyline.map-edge") ?? [])].map(
      (edge) => `${edge.getAttribute("data-from")}→${edge.getAttribute("data-to")}`,
    )
    expect(edges).toContain(`${D1}→${D2}`)
    expect(edges).not.toContain(`${ROOT}→${D2}`)
    expect(edges).toContain(`${ROOT}→${D0}`)
    expect(edges).toContain(`${D0}→${D1}`)

    dispose()
    releaseChat()
  })

  test("AC-6 : la bascule List / Map ne change pas de session et ne relit pas le fil affiché", async () => {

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
