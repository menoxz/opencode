import { beforeAll, beforeEach, describe, expect, test, vi } from "vitest"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { createComponent } from "solid-js"
import { render } from "solid-js/web"
import { Thread } from "./Thread"

/**
 * D-0030 — la largeur réglée doit **atteindre le DOM**, pas seulement l'état.
 *
 * Ce que ces tests distinguent, et que rien d'autre ne distinguait : `width.ts` portait la valeur sous
 * forme de **chaîne** CSS. Fusionnée par `Object.assign` dans `Thread.tsx`, elle ne produisait que des
 * clés `"0"`, `"1"`, … ; le navigateur les ignore, et `.thread-stage` retombait sur
 * `:root { --thread-copy: 80ch }` — 706,562 px mesurés à 1256 comme à 1896 px de fenêtre. Le test lit
 * donc la propriété **inline** de `.thread` : c'est le seul état observable du transport, et il est
 * rouge avant le correctif (le rouge est relevé dans le compte rendu, pas supposé).
 *
 * jsdom ne calcule aucune mise en page : `clientWidth` vaut toujours 0 et `getBoundingClientRect` rend
 * des zéros. Les deux mesures de la décision sont donc simulées explicitement — `.thread` = 928 px
 * (`room()`, mesure QA), scène = 706,562 px (`80ch`) — et cette simulation **est** le sujet de `AC-4` :
 * le corps racine masqué mesure 0, la scène qu'il habite ne mesure pas 0.
 *
 * Le fichier est un `.ts` : le rendu passe par `createComponent`, sans JSX (précédent :
 * `copy-guard.test.ts`, `liveness.test.ts`).
 */

const SESSION = "ses_d0030"
/** `room()` = `.thread` clientWidth, mesure QA à 1256 px de fenêtre. */
const ROOM = 928
/** La largeur peinte au défaut `80ch`, mesure QA (1256 et 1896 px). */
const STAGE = 706.562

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

/** Les deux mesures de mise en page que jsdom ne calcule pas, et leur restauration. */
const CLIENT_WIDTH = Object.getOwnPropertyDescriptor(Element.prototype, "clientWidth")
const BOUNDING_RECT = Element.prototype.getBoundingClientRect

function stubLayout(): () => void {
  Object.defineProperty(Element.prototype, "clientWidth", {
    configurable: true,
    get(this: Element) {
      if (this.classList.contains("thread")) return ROOM
      if (this.classList.contains("thread-stage")) return STAGE
      return 0
    },
  })
  // Le rectangle du corps **suit son état réel** : masqué (`display: none`), il mesure 0 — c'est
  // exactement ce que jsdom laisserait croire d'un corps visible, et c'est le défaut de `AC-4`.
  Element.prototype.getBoundingClientRect = function (this: Element) {
    const hidden = this.classList.contains("thread-body") && (this as HTMLElement).style.display === "none"
    const width = hidden ? 0 : STAGE
    return { x: 0, y: 0, top: 0, left: 0, right: width, bottom: 600, width, height: 600, toJSON: () => ({}) } as DOMRect
  }
  return () => {
    if (CLIENT_WIDTH) Object.defineProperty(Element.prototype, "clientWidth", CLIENT_WIDTH)
    else Reflect.deleteProperty(Element.prototype, "clientWidth")
    Element.prototype.getBoundingClientRect = BOUNDING_RECT
  }
}

beforeAll(() => {
  const scope = globalThis as unknown as { ResizeObserver?: unknown }
  if (typeof scope.ResizeObserver !== "function") {
    scope.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  }
  // `ResizeObserver` et la capture de pointeur sont dans le **milieu de rendu** de l'écran : on les
  // comble ici plutôt que d'affaiblir `Thread` pour un environnement de test.
  const element = Element.prototype as unknown as Record<string, unknown>
  if (typeof element.scrollTo !== "function") element.scrollTo = () => undefined
  if (typeof element.setPointerCapture !== "function") element.setPointerCapture = () => undefined
  if (typeof element.releasePointerCapture !== "function") element.releasePointerCapture = () => undefined
})

beforeEach(() => {
  window.localStorage.clear()
  document.body.innerHTML = ""
  vi.clearAllMocks()
})

const settle = async () => {
  await new Promise((ready) => setTimeout(ready, 0))
  await new Promise((ready) => setTimeout(ready, 0))
}

function mountThread() {
  const root = document.createElement("div")
  document.body.appendChild(root)
  const dispose = render(
    () => createComponent(Thread, { sessionId: SESSION, title: "Session", onBack: () => undefined }),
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

const threadNode = (root: HTMLElement) => root.querySelector(".thread") as HTMLElement
/** La valeur **inline** : vide tant que le transport ne pose rien, sinon `<n>px`. */
const copy = (root: HTMLElement) => threadNode(root).style.getPropertyValue("--thread-copy")

/**
 * Le geste tel que la poignée le reçoit (`ThreadGrip.tsx:29`, `width.ts:93-108`).
 * `MouseEvent` porte `clientX` et le nom `pointer*` : jsdom n'a pas toujours `PointerEvent`, et le
 * glissement ne dépend que du déplacement horizontal.
 */
function drag(root: HTMLElement, side: "left" | "right", delta: number) {
  const grip = root.querySelector(
    side === "left" ? ".thread-resize-left" : ".thread-resize:not(.thread-resize-left)",
  ) as HTMLElement | null
  expect(grip).not.toBeNull()
  const base = { bubbles: true, cancelable: true, clientX: 500 }
  grip?.dispatchEvent(new MouseEvent("pointerdown", base))
  grip?.dispatchEvent(new MouseEvent("pointermove", { ...base, clientX: 500 + delta }))
  grip?.dispatchEvent(new MouseEvent("pointerup", { ...base, clientX: 500 + delta }))
}

describe("D-0030 — la largeur réglée atteint le DOM", () => {
  test("AC-1 : une largeur réglée (900) pose --thread-copy sur .thread, sans clé numérique", async () => {
    window.localStorage.setItem("webui:thread-width", "900")
    const restore = stubLayout()
    const { root, dispose } = mountThread()
    await settle()

    expect(copy(root)).toBe("900px")
    // Contraste retenu par la décision : `--agents-width`, clé littérale, s'appliquait déjà. C'est ce
    // contraste qui rend le défaut lisible — la chaîne mourait, l'objet survit.
    expect(threadNode(root).style.getPropertyValue("--agents-width")).toMatch(/^\d+px$/)
    // `Object.assign({}, <chaîne>)` produisait `{"0":"-","1":"-",…}` ; aucune de ces clés n'existe ici.
    expect(Array.from(threadNode(root).style).filter((name) => /^\d+$/.test(name))).toEqual([])

    dispose()
    restore()
  })

  test("AC-2 : un glissement élargit au-delà de 706,6 px et persiste la valeur", async () => {
    const restore = stubLayout()
    const { root, dispose } = mountThread()
    await settle()

    // 707 (scène arrondie) + 2 × 100 : la largeur de départ est mesurée, le delta est symétrique.
    drag(root, "right", 100)

    expect(Number.parseFloat(copy(root))).toBeGreaterThan(706.6)
    expect(copy(root)).toBe("907px")
    expect(Number.parseFloat(copy(root))).toBeLessThanOrEqual(ROOM)
    expect(window.localStorage.getItem("webui:thread-width")).toBe("907")
    // La poignée gauche applique la même règle, en sens inverse : 907 − 2 × 50 = 807.
    drag(root, "left", -50)
    expect(copy(root)).toBe("807px")

    dispose()
    restore()
  })

  test("AC-3 : sans réglage, aucune propriété inline ; le double-clic la retire", async () => {
    const restore = stubLayout()
    const first = mountThread()
    await settle()

    expect(copy(first.root)).toBe("")
    // Le repli n'est pas dans le style inline : il reste celui de la feuille, une seule source.
    const css = readFileSync(resolve(process.cwd(), "src/screens/thread/thread.css"), "utf8")
    expect(css).toContain("--thread-copy: 80ch;")
    first.dispose()

    // Contrôle positif du retrait : une valeur réglée arrive, le double-clic la fait partir.
    window.localStorage.setItem("webui:thread-width", "900")
    const second = mountThread()
    await settle()
    expect(copy(second.root)).toBe("900px")

    const grip = second.root.querySelector(".thread-resize") as HTMLElement
    grip.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }))
    await settle()
    expect(copy(second.root)).toBe("")
    expect(window.localStorage.getItem("webui:thread-width")).toBeNull()

    second.dispose()
    restore()
  })

  test("AC-4 : corps racine masqué, la mesure de départ vient de la scène visible", async () => {
    const restore = stubLayout()
    const { root, dispose } = mountThread()
    await settle()

    const body = root.querySelector(".thread-body") as HTMLElement
    expect(body).not.toBeNull()
    // L'état réel d'une vue enfant ou de `Logs` (`ThreadBody.tsx:201`).
    body.style.display = "none"
    // Contrôle positif : le corps masqué mesure bien 0 — sinon le test ne prouverait rien.
    expect(body.getBoundingClientRect().width).toBe(0)

    drag(root, "right", 100)

    // 0 + 2 × 100 donnait 200, donc le plancher 320 : c'est le défaut adjacent que la décision nomme.
    expect(copy(root)).toBe("907px")
    expect(copy(root)).not.toBe("320px")

    dispose()
    restore()
  })
})
