import { afterEach, describe, expect, test, vi } from "vitest"
import { createSignal } from "solid-js"
import { render } from "solid-js/web"
import { ThreadLive } from "./parts/ThreadLive"
import { createLiveClock, createLiveFeed } from "./runtime"
import { workingSince } from "../../domain/thread"
import { emptyChatState, type ChatState, type StreamMessage } from "../../domain/stream"

/**
 * D-0032 — la ligne d'état affiche une durée vécue.
 *
 * Le point testé est la **chaîne** : `workingSince` choisit le départ, `createLiveClock` bat la
 * seconde, `ThreadLive` n'affiche « Working… » que sous la seconde. Les faux minuteries sont
 * nécessaires : sans elles, « 12 s » demanderait d'attendre douze secondes.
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

const text = (root: HTMLElement) => root.querySelector(".thread-live-text")?.textContent ?? ""

const chat = (patch: Partial<ChatState> = {}): ChatState => ({ ...emptyChatState("live-line"), ...patch })

const step = (startedAt?: number) => ({
  kind: "step" as const,
  id: "p1",
  callID: "p1",
  tool: "bash",
  state: "running" as const,
  title: "npm test",
  ...(startedAt === undefined ? {} : { startedAt }),
})

const user = (created?: number): StreamMessage => ({ id: "u1", role: "user", created, parts: [] })
const assistant = (startedAt?: number): StreamMessage => ({ id: "a1", role: "assistant", parts: [step(startedAt)] })

/** Le montage réel : `Thread` passe un état, et la ligne reçoit `working`, `since` et `now`. */
function Probe(props: { busy: () => boolean; state: () => ChatState }) {
  const feed = createLiveFeed(() => ({ busy: props.busy, state: props.state }))
  return <ThreadLive live={feed()} />
}

afterEach(() => {
  vi.useRealTimers()
  document.body.innerHTML = ""
})

describe("D-0032 — feedback d'exécution horodaté", () => {
  test("AC-1 sous la seconde le mot seul, puis 12 s et 1m 12s (faux minuteries)", () => {
    vi.useFakeTimers()
    vi.setSystemTime(0)
    const [busy] = createSignal(true)
    const state = chat({ status: "busy" })
    const probe = mount(() => <Probe busy={busy} state={() => state} />)

    expect(text(probe.root)).toBe("Working…")

    vi.advanceTimersByTime(12_000)
    expect(text(probe.root)).toBe("Working for 12s")

    vi.advanceTimersByTime(60_000)
    expect(text(probe.root)).toBe("Working for 1m 12s")

    probe.dispose()
  })

  test("AC-2 deux ticks donnent deux textes, et l'horloge s'arrête au repos", async () => {
    vi.useFakeTimers()
    vi.setSystemTime(0)
    const [busy, setBusy] = createSignal(true)
    let clockNow: () => number = () => -1
    const probe = mount(() => {
      const now = createLiveClock(busy)
      clockNow = now
      return <ThreadLive live={{ status: "busy", working: busy(), since: 0, now: now() }} />
    })

    vi.advanceTimersByTime(1_000)
    const first = text(probe.root)
    vi.advanceTimersByTime(1_000)
    const second = text(probe.root)
    expect(first).toBe("Working for 1s")
    expect(second).toBe("Working for 2s")
    expect(second).not.toBe(first)

    setBusy(false)
    await Promise.resolve()
    const stopped = clockNow()
    vi.advanceTimersByTime(5_000)
    // Le minuteur est mort : sans cela, un run fini continuerait de faire battre l'écran.
    expect(clockNow()).toBe(stopped)
    expect(text(probe.root)).toBe("")

    probe.dispose()
  })

  test("AC-3 ancrage : dernier message utilisateur, sinon premier pas, sinon passage à busy", () => {
    vi.useFakeTimers()
    vi.setSystemTime(10_000)

    const withUser = chat({ status: "busy", order: ["u1", "a1"], messages: { u1: user(5_000), a1: assistant(4_000) } })
    const a = mount(() => <Probe busy={() => true} state={() => withUser} />)
    expect(text(a.root)).toBe("Working for 5s")
    a.dispose()

    const noUser = chat({ status: "busy", order: ["a1"], messages: { a1: assistant(7_000) } })
    const b = mount(() => <Probe busy={() => true} state={() => noUser} />)
    expect(text(b.root)).toBe("Working for 3s")
    b.dispose()

    const neither = chat({ status: "busy" })
    const c = mount(() => <Probe busy={() => true} state={() => neither} />)
    expect(text(c.root)).toBe("Working…")
    vi.advanceTimersByTime(4_000)
    expect(text(c.root)).toBe("Working for 4s")
    c.dispose()

    // La projection est pure : aucune horloge n'est lue, le départ se déduit des seules données.
    expect(workingSince([user(5_000), assistant(4_000)])).toBe(5_000)
    expect(workingSince([assistant(7_000)])).toBe(7_000)
    expect(workingSince([assistant(undefined)])).toBeUndefined()
    expect(workingSince([])).toBeUndefined()
  })

  test("AC-5 la ligne reste une seule annonce", () => {
    const probe = mount(() => <ThreadLive live={{ status: "busy", working: true, since: 0, now: 12_000 }} />)

    expect(text(probe.root)).toBe("Working for 12s")
    // Un seul mot, et le spinner reste hors de l'annonce : le conteneur est le seul à parler.
    expect(probe.root.querySelectorAll(".thread-live-text").length).toBe(1)
    expect(probe.root.querySelector('.thread-live[role="status"]')?.getAttribute("aria-live")).toBe("polite")
    expect(probe.root.querySelector(".thread-live-spin")?.getAttribute("aria-hidden")).toBe("true")

    probe.dispose()
  })
})
