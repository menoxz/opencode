import { describe, expect, test, vi } from "vitest"
import { render } from "solid-js/web"
import type { ReasoningBlock, StepView } from "../../../domain/thread"
import { ReasoningLine } from "./ReasoningLine"
import { StepLine } from "./StepLine"

/**
 * L'infobulle d'audit d'une ligne suit le curseur (`D-0022`).
 *
 * Le défaut relevé : `StepLine` enveloppe une ligne du fil, l'infobulle partait de `rect.right` — donc de
 * la **fin** d'une ligne large — et se faisait couper par le bord droit de la fenêtre. Les identifiants
 * qu'elle porte ne servent qu'à être recopiés ; une bulle coupée ne les donne pas.
 *
 * Ce test tient le comportement, pas la prop : il survole la ligne et lit la position de la bulle. La
 * géométrie de jsdom est nulle partout, ce qui est justement le cas où le suivi est la seule position
 * possible.
 */
function mount(node: () => unknown) {
  const root = document.createElement("div")
  document.body.appendChild(root)
  const dispose = render(node as () => never, root)
  return {
    root,
    dispose: () => {
      dispose()
      root.remove()
    },
  }
}

const step: StepView = {
  kind: "step",
  id: "part-1",
  callID: "call-1",
  messageID: "msg-1",
  tool: "read",
  state: "executed",
  title: "a.ts",
  startedAt: 0,
  endedAt: 1,
} as StepView

const block: ReasoningBlock = { id: "reason-1", messageID: "msg-1", text: "réfléchit", streaming: false }

const bubble = () => document.querySelector('[role="tooltip"]') as HTMLElement | null

/** Ouvre par un survol à (100, 100), puis vérifie que la bulle suit un déplacement. */
function followsCursor(root: HTMLElement) {
  const host = root.querySelector(".ui-tip-host") as HTMLElement
  host.dispatchEvent(new MouseEvent("mouseenter", { clientX: 100, clientY: 100 }))
  vi.advanceTimersByTime(400)
  const tip = bubble() as HTMLElement
  expect(tip).not.toBeNull()
  expect(tip.style.left).toBe("112px")
  expect(tip.style.top).toBe("112px")
  host.dispatchEvent(new MouseEvent("mousemove", { clientX: 200, clientY: 150, bubbles: true }))
  expect(tip.style.left).toBe("212px")
  expect(tip.style.top).toBe("162px")
}

describe("infobulle d'audit — StepLine", () => {
  test("suit le curseur", () => {
    vi.useFakeTimers()
    const { root, dispose } = mount(() => <StepLine step={step} />)
    followsCursor(root)
    dispose()
    vi.useRealTimers()
  })
})

describe("infobulle d'audit — ReasoningLine", () => {
  test("suit le curseur", () => {
    vi.useFakeTimers()
    const { root, dispose } = mount(() => <ReasoningLine block={block} />)
    followsCursor(root)
    dispose()
    vi.useRealTimers()
  })
})

/**
 * Le repli : sans identifiant, la ligne est rendue **sans** infobulle. Une ligne non auditable ne doit pas
 * hériter d'un survol qui ne dit rien.
 */
describe("infobulle d'audit — absence d'identifiant", () => {
  test("pas de bulle sans messageID", () => {
    vi.useFakeTimers()
    const { root, dispose } = mount(() => <StepLine step={{ ...step, messageID: undefined } as StepView} />)
    expect(root.querySelector(".ui-tip-host")).toBeNull()
    dispose()
    vi.useRealTimers()
  })
})
