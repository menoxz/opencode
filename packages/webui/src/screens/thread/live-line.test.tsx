import { afterEach, describe, expect, test, vi } from "vitest"
import { createSignal } from "solid-js"
import { render } from "solid-js/web"
import { ThreadLive } from "./parts/ThreadLive"
import { createLiveClock, createLiveFeed } from "./runtime"
import { liveSince, workingSince } from "../../domain/thread"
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

/**
 * Les millisecondes lisibles dans le libellé, pour comparer des durées entre deux relevés.
 *
 * `Working…` vaut `0` : c'est le mot seul, affiché sous la seconde (`ThreadLive.tsx:40`). `undefined`
 * signifie « aucune durée affichée » — la ligne nomme alors autre chose qu'un travail en cours.
 */
function elapsedMs(label: string): number | undefined {
  if (label === "Working…") return 0
  const match = /^Working for (?:(\d+)m )?(\d+)s$/.exec(label)
  if (!match) return undefined
  return Number(match[1] ?? 0) * 60_000 + Number(match[2]) * 1_000
}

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

/**
 * D-0033 — la durée repart du **run courant** et ne recule pas pendant un épisode.
 *
 * Défaut d'origine (QA du 2026-11-23) : sur un run neuf, la ligne affichait `Working for 40m 53s` à la
 * première milliseconde, puis `2s` quelques secondes plus tard. L'ancre prenait le dernier message
 * utilisateur — celui du tour *précédent* — et changeait quand un message arrivait en cours d'épisode.
 */
describe("D-0033 — l'ancre de la ligne repart du run courant", () => {
  const minutes = (n: number) => n * 60_000

  test("AC-1 un run neuf ne reprend pas l'ancre d'un tour antérieur (‑40 min)", () => {
    vi.useFakeTimers()
    vi.setSystemTime(0)
    const [busy, setBusy] = createSignal(false)
    // L'état du repos : l'unique message utilisateur date d'un tour terminé il y a quarante minutes.
    const state = chat({ status: "idle", order: ["u0"], messages: { u0: user(-minutes(40)) } })
    const probe = mount(() => <Probe busy={busy} state={() => state} />)

    setBusy(true)
    const first = text(probe.root)
    vi.advanceTimersByTime(1_000)
    const second = text(probe.root)

    expect(first).not.toContain("40m")
    expect(elapsedMs(first)).toBeLessThanOrEqual(2_000)
    expect(elapsedMs(second)).toBeLessThanOrEqual(2_000)

    probe.dispose()
  })

  test("AC-2 dix relevés espacés de 400 ms : aucune durée ne décroît", () => {
    vi.useFakeTimers()
    vi.setSystemTime(0)
    const [busy] = createSignal(true)
    const old = user(-minutes(40))
    const [state, setState] = createSignal(
      chat({ status: "busy", order: ["u0"], messages: { u0: old } }),
    )
    const probe = mount(() => <Probe busy={busy} state={state} />)

    const seen: number[] = []
    for (let i = 1; i <= 10; i++) {
      vi.advanceTimersByTime(400)
      // Un message arrive au milieu de l'épisode : c'est ce qui faisait reculer la durée (QA).
      if (i === 4) {
        setState(chat({ status: "busy", order: ["u0", "u1"], messages: { u0: old, u1: user(Date.now()) } }))
      }
      const value = elapsedMs(text(probe.root))
      expect(value).not.toBeUndefined()
      seen.push(value ?? -1)
    }
    probe.dispose()

    for (let i = 1; i < seen.length; i++) expect(seen[i]).toBeGreaterThanOrEqual(seen[i - 1])
  })

  test("AC-3 deux épisodes successifs : la seconde durée repart de zéro", () => {
    vi.useFakeTimers()
    vi.setSystemTime(0)
    const [busy, setBusy] = createSignal(true)
    const state = chat({ status: "busy", order: ["u1"], messages: { u1: user(0) } })
    const probe = mount(() => <Probe busy={busy} state={() => state} />)

    vi.advanceTimersByTime(60_000)
    expect(text(probe.root)).toBe("Working for 1m 00s")

    setBusy(false)
    vi.advanceTimersByTime(5_000)
    expect(text(probe.root)).toBe("")

    setBusy(true)
    expect(elapsedMs(text(probe.root))).toBeLessThanOrEqual(2_000)
    vi.advanceTimersByTime(1_000)
    expect(text(probe.root)).toBe("Working for 1s")

    probe.dispose()
  })

  test("AC-4 envoi optimiste : démarre sous 2 s, puis avance d'une seconde par seconde", () => {
    vi.useFakeTimers()
    vi.setSystemTime(0)
    const [busy, setBusy] = createSignal(false)
    const [state, setState] = createSignal(chat({ status: "idle" }))
    const probe = mount(() => <Probe busy={busy} state={state} />)

    // Le message part daté de maintenant ; le passage à `busy` arrive deux secondes plus tard, après
    // le sondage — c'est le délai qui rendait l'ancrage sur `busy` seul insuffisant.
    setState(chat({ status: "busy", order: ["u1"], messages: { u1: user(0) } }))
    vi.advanceTimersByTime(2_000)
    setBusy(true)
    const first = elapsedMs(text(probe.root)) ?? -1
    vi.advanceTimersByTime(1_000)
    const second = elapsedMs(text(probe.root)) ?? -1
    vi.advanceTimersByTime(1_000)
    const third = elapsedMs(text(probe.root)) ?? -1
    probe.dispose()

    expect(first).toBeLessThanOrEqual(2_000)
    // Pas de saut : chaque seconde affichée vaut une seconde de temps réel.
    expect(second - first).toBeGreaterThanOrEqual(900)
    expect(third - second).toBeGreaterThanOrEqual(900)
    expect(third - second).toBeLessThan(1_500)
  })

  test("AC-5 unitaires : plancher du flip, message en cours d'épisode, remise à zéro", () => {
    vi.useFakeTimers()
    vi.setSystemTime(0)
    // La fonction est pure : le départ ne peut pas précéder le passage à `busy`.
    expect(liveSince(1_000, [user(0)])).toBe(1_000)
    expect(liveSince(1_000, [user(5_000)])).toBe(5_000)
    expect(liveSince(1_000, [])).toBe(1_000)
    expect(liveSince(1_000, [assistant(4_000)])).toBe(4_000)

    const [busy, setBusy] = createSignal(true)
    const [state, setState] = createSignal<ChatState>(chat({ status: "busy" }))
    const probe = mount(() => <Probe busy={busy} state={state} />)

    vi.advanceTimersByTime(4_000)
    expect(text(probe.root)).toBe("Working for 4s")

    // Un message daté de maintenant arrive pendant l'épisode : l'ancre posée ne bouge pas.
    setState(chat({ status: "busy", order: ["u1"], messages: { u1: user(9_000) } }))
    expect(text(probe.root)).toBe("Working for 4s")
    vi.advanceTimersByTime(1_000)
    expect(text(probe.root)).toBe("Working for 5s")

    // La retombée efface l'ancre : l'épisode suivant ne peut pas hériter de celui-ci.
    setBusy(false)
    vi.advanceTimersByTime(10_000)
    setBusy(true)
    expect(elapsedMs(text(probe.root))).toBeLessThanOrEqual(2_000)

    probe.dispose()
  })

  test("AC-6 battement : dix secondes de run calme produisent dix valeurs distinctes", () => {
    vi.useFakeTimers()
    vi.setSystemTime(0)
    const [busy] = createSignal(true)
    const state = chat({ status: "busy" })
    const probe = mount(() => <Probe busy={busy} state={() => state} />)

    const seen: string[] = []
    for (let i = 0; i < 10; i++) {
      vi.advanceTimersByTime(1_000)
      seen.push(text(probe.root))
    }
    probe.dispose()

    expect(new Set(seen).size).toBeGreaterThanOrEqual(6)
  })

  /**
   * Le gel mesuré en QA : `1m 08s` affiché pendant ~11 s, puis `1m 26s` d'un coup.
   *
   * Cause reproduite : `createLiveClock` recrée son intervalle à chaque passage de `busy` à vrai
   * (`runtime.ts:83-89`) ; quand `busy` bat plus vite que la seconde — statut de flux et sondage
   * composent (`activity.ts:20`) — le minuteur meurt avant d'avoir tiré, et l'heure rendue reste celle
   * du dernier tick. L'heure relue est donc en retard de tout le battement, puis saute.
   */
  test("AC-6b gel : l'horloge relit l'heure à chaque reprise, pas celle d'il y a 11 s", () => {
    vi.useFakeTimers()
    vi.setSystemTime(0)
    const [busy, setBusy] = createSignal(true)
    let clock: () => number = () => -1
    const probe = mount(() => {
      clock = createLiveClock(busy)
      return <span />
    })

    vi.advanceTimersByTime(3_000)
    expect(clock()).toBe(3_000)

    // Battement mesuré : plus court que l'intervalle, donc aucun tick n'a le temps de tirer.
    for (let i = 0; i < 10; i++) {
      vi.advanceTimersByTime(500)
      setBusy(i % 2 === 1)
    }
    const after = clock()
    probe.dispose()

    // 5 s de temps réel se sont écoulés pendant le battement : l'heure doit les avoir vus.
    expect(after).toBe(8_000)
  })
})
