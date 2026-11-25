import { afterEach, describe, expect, test, vi } from "vitest"
import { createSignal } from "solid-js"
import { render } from "solid-js/web"
import { ThreadLive } from "./parts/ThreadLive"
import { createLiveClock, createLiveFeed } from "./runtime"
import { turnInProgress, turnStartedAt } from "../../domain/thread"
import { emptyChatState, applyEvent, toStreamEvent, type ChatState, type StreamMessage } from "../../domain/stream"

/**
 * D-0032 puis D-0035 — la ligne d'état affiche une durée vécue.
 *
 * Le point testé est la **chaîne** : l'ancre vient du tour en cours, `createLiveClock` bat la seconde,
 * `ThreadLive` n'affiche « Working… » que sous la seconde. Les faux minuteries sont nécessaires : sans
 * elles, « 12 s » demanderait d'attendre douze secondes.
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

/** Un `message.updated` tel que le flux le publie, réduit par la même chaîne que l'écran. */
const messageEvent = (
  id: string,
  role: "user" | "assistant",
  time: { created?: number; completed?: number },
  extra: Record<string, unknown> = {},
) =>
  toStreamEvent({
    type: "message.updated",
    properties: { sessionID: "live-line", info: { id, role, time, ...extra } },
  })

/** L'état réellement obtenu par les événements — un message fabriqué ne prouve pas la réduction. */
const fromEvents = (events: ReturnType<typeof toStreamEvent>[]): ChatState =>
  events.reduce(applyEvent, chat())

const step = (startedAt?: number) => ({
  kind: "step" as const,
  id: "p1",
  callID: "p1",
  tool: "bash",
  state: "running" as const,
  title: "npm test",
  ...(startedAt === undefined ? {} : { startedAt }),
})

/** Un message du fil : `created` date le tour, `completed` le ferme, les parts portent les pas. */
const user = (id: string, created?: number): StreamMessage => ({ id, role: "user", created, parts: [] })
const assistant = (id: string, created?: number, patch: Partial<StreamMessage> = {}): StreamMessage => ({
  id,
  role: "assistant",
  created,
  parts: [step(created)],
  ...patch,
})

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
    const state = chat({ status: "busy", order: ["u1"], messages: { u1: user("u1", 0) } })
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
 * L'attente du fournisseur — le gel mesuré du 2026-11-25 (13,5 s médian, 76 s p95 à cache chaud).
 *
 * Entre la fin d'une étape et le premier token de la suivante, le harnais travaille mais aucune
 * étape ne tourne : « Working… » ne le distingue pas d'un blocage. Le libellé nomme alors l'attente,
 * et la durée se compte **depuis son début**, pas depuis le départ du tour.
 */
describe("l'attente du modèle est nommée", () => {
  test("un outil terminé sans étape en cours : le mot nomme l'attente, puis sa durée", () => {
    vi.useFakeTimers()
    vi.setSystemTime(0)
    const [busy] = createSignal(true)
    const done = { ...step(), state: "executed" as const }
    const state = chat({
      status: "busy",
      order: ["u1", "a1"],
      messages: { u1: user("u1", 0), a1: assistant("a1", 0, { parts: [done] }) },
    })
    const probe = mount(() => <Probe busy={busy} state={() => state} />)

    expect(text(probe.root)).toBe("Waiting for the model…")
    vi.advanceTimersByTime(12_000)
    expect(text(probe.root)).toBe("Waiting for the model for 12s")
    probe.dispose()
  })

  test("au tout début d'un tour, la ligne garde son libellé de travail", () => {
    vi.useFakeTimers()
    vi.setSystemTime(0)
    const [busy] = createSignal(true)
    const state = chat({ status: "busy", order: ["u1"], messages: { u1: user("u1", 0) } })
    const probe = mount(() => <Probe busy={busy} state={() => state} />)

    expect(text(probe.root)).toBe("Working…")
    vi.advanceTimersByTime(3_000)
    expect(text(probe.root)).toBe("Working for 3s")
    probe.dispose()
  })

  test("pendant une étape en cours, le libellé reste celui du travail", () => {
    vi.useFakeTimers()
    vi.setSystemTime(0)
    const [busy] = createSignal(true)
    const state = chat({
      status: "busy",
      order: ["u1", "a1"],
      messages: { u1: user("u1", 0), a1: assistant("a1", 0) },
    })
    const probe = mount(() => <Probe busy={busy} state={() => state} />)

    expect(text(probe.root)).toBe("Working…")
    vi.advanceTimersByTime(3_000)
    expect(text(probe.root)).toBe("Working for 3s")
    probe.dispose()
  })
})

/**
 * D-0035 — la durée et la visibilité viennent du **tour en cours**, plus du front `busy`.
 *
 * Défauts mesurés en QA le 2026-11-23 : `40m 53s` au départ d'un run neuf (ancre prise sur le tour
 * précédent), `42m 09s → 2s` (recul quand `busy` bat), `1m 03s` figé avec une ligne persistante après
 * la fin du tour, et ligne **vide** pendant un run d'outil (`F-QA-23`).
 */
describe("D-0035 — la durée part du tour en cours", () => {
  test("AC-1 un message assistant en cours daté de 12 s affiche 12 s, busy faux comme vrai", () => {
    vi.useFakeTimers()
    vi.setSystemTime(0)
    const state = chat({ status: "idle", order: ["a1"], messages: { a1: assistant("a1", -12_000) } })

    for (const busy of [false, true]) {
      const probe = mount(() => <Probe busy={() => busy} state={() => state} />)
      expect(text(probe.root)).toBe("Working for 12s")
      probe.dispose()
    }
  })

  test("AC-2 busy battant dans le même tour : aucune décroissance, aucun redémarrage", () => {
    vi.useFakeTimers()
    vi.setSystemTime(0)
    const [busy, setBusy] = createSignal(true)
    const state = chat({ status: "busy", order: ["a1"], messages: { a1: assistant("a1", 0) } })
    const probe = mount(() => <Probe busy={busy} state={() => state} />)

    const seen: number[] = []
    for (const value of [true, false, true, false, false, true, false, true]) {
      setBusy(value)
      vi.advanceTimersByTime(1_000)
      seen.push(elapsedMs(text(probe.root)) ?? -1)
    }
    probe.dispose()

    for (let i = 1; i < seen.length; i++) expect(seen[i]).toBeGreaterThanOrEqual(seen[i - 1])
    // Aucun redémarrage : huit secondes vécues, la dernière valeur les porte.
    expect(seen[seen.length - 1]).toBeGreaterThanOrEqual(7_000)
  })

  test("AC-3 un nouveau tour repart de zéro après un tour fini", () => {
    vi.useFakeTimers()
    vi.setSystemTime(0)
    const [busy] = createSignal(true)
    const done = chat({
      status: "idle",
      order: ["u1", "a1"],
      messages: { u1: user("u1", -20_000), a1: assistant("a1", -10_000, { completed: -9_000 }) },
    })

    const fresh = chat({
      status: "busy",
      order: ["u1", "a1", "u2", "a2"],
      messages: { ...done.messages, u2: user("u2", 0), a2: assistant("a2", 0) },
    })
    const probe = mount(() => <Probe busy={busy} state={() => fresh} />)
    expect(text(probe.root)).toBe("Working…")
    vi.advanceTimersByTime(5_000)
    expect(text(probe.root)).toBe("Working for 5s")
    probe.dispose()
  })

  test("AC-4 envoi optimiste sans message assistant : ligne présente, durée depuis l'utilisateur", () => {
    vi.useFakeTimers()
    vi.setSystemTime(0)
    const [busy] = createSignal(true)
    const state = chat({ status: "idle", order: ["u1"], messages: { u1: user("u1", 0) } })
    const probe = mount(() => <Probe busy={busy} state={() => state} />)

    expect(text(probe.root)).toBe("Working…")
    vi.advanceTimersByTime(3_000)
    expect(text(probe.root)).toBe("Working for 3s")
    probe.dispose()
  })

  test("AC-5 aucun horodatage : le mot seul, jamais 0ms ni durée inventée", () => {
    vi.useFakeTimers()
    vi.setSystemTime(0)
    const [busy] = createSignal(true)
    const state = chat({ status: "busy" })
    const probe = mount(() => <Probe busy={busy} state={() => state} />)

    expect(text(probe.root)).toBe("Working…")
    vi.advanceTimersByTime(10_000)
    expect(text(probe.root)).toBe("Working…")
    expect(text(probe.root)).not.toContain("ms")
    probe.dispose()
  })

  test("AC-6 run d'outil sans texte assistant : la ligne est présente (F-QA-23)", () => {
    vi.useFakeTimers()
    vi.setSystemTime(0)
    // `busy` est faux : c'est le flux qui ne dit rien pendant l'outil, pas le tour qui s'arrête.
    const state = chat({
      status: "idle",
      order: ["u1", "a1"],
      messages: { u1: user("u1", -8_000), a1: assistant("a1", -4_000) },
    })
    const probe = mount(() => <Probe busy={() => false} state={() => state} />)

    expect(text(probe.root)).toBe("Working for 4s")
    probe.dispose()
  })
})

/**
 * D-0036 — la ligne se **ferme** sur le tour terminé, et l'ancre ne repart pas à chaque itération.
 *
 * Deux défauts mesurés en QA : la ligne survivait à `time.completed` (`Working for 1m 42s` à +92 s,
 * `F-QA-30`) parce que la réduction jetait `completed` ; et la durée repartait entre deux itérations
 * (`F-V35-3`) parce que l'ancre prenait le dernier assistant ouvert. Le serveur crée **un assistant
 * par itération** (`prompt.ts:2091-2106`), donc « dernier assistant » n'est jamais « début du tour ».
 */
describe("D-0036 — la ligne se ferme sur le tour", () => {
  test("AC-2 tour à deux assistants : l'ancre est le premier, la durée ne repart pas", () => {
    vi.useFakeTimers()
    vi.setSystemTime(0)
    const state = chat({
      status: "busy",
      order: ["u1", "a1", "a2"],
      messages: {
        u1: user("u1", -60_000),
        a1: assistant("a1", -30_000, { completed: -20_000 }),
        a2: assistant("a2", -5_000),
      },
    })
    const probe = mount(() => <Probe busy={() => true} state={() => state} />)

    // 30 s depuis le premier assistant du tour, jamais 5 s depuis la seconde itération.
    expect(text(probe.root)).toBe("Working for 30s")
    vi.advanceTimersByTime(10_000)
    expect(text(probe.root)).toBe("Working for 40s")
    probe.dispose()
  })

  test("AC-3 fenêtre inter-itérations : status busy et dernier assistant fini ⇒ ligne présente", () => {
    vi.useFakeTimers()
    vi.setSystemTime(0)
    const state = chat({
      status: "busy",
      order: ["u1", "a1"],
      messages: { u1: user("u1", -20_000), a1: assistant("a1", -10_000, { completed: -9_000 }) },
    })
    const probe = mount(() => <Probe busy={() => true} state={() => state} />)

    expect(text(probe.root)).toBe("Working for 10s")
    vi.advanceTimersByTime(5_000)
    expect(text(probe.root)).toBe("Working for 15s")
    probe.dispose()
  })

  test("AC-4 completed posé et status idle : la ligne est absente, même après un tick", () => {
    vi.useFakeTimers()
    vi.setSystemTime(0)
    // L'état vient des **événements**, pas d'un message fabriqué : c'est le chemin qui jetait
    // `completed` (F-QA-30). Un état fabriqué aurait été vert avant le correctif.
    const state = fromEvents([
      messageEvent("u1", "user", { created: -20_000 }),
      messageEvent("a1", "assistant", { created: -10_000, completed: -9_000 }),
    ])
    const probe = mount(() => <Probe busy={() => false} state={() => state} />)

    expect(text(probe.root)).toBe("")
    vi.advanceTimersByTime(5_000)
    expect(text(probe.root)).toBe("")
    probe.dispose()
  })

  test("AC-5 assistant aborted portant completed : la ligne est absente", () => {
    vi.useFakeTimers()
    vi.setSystemTime(0)
    const state = fromEvents([
      messageEvent("u1", "user", { created: -20_000 }),
      messageEvent(
        "a1",
        "assistant",
        { created: -10_000, completed: -9_000 },
        { error: { name: "MessageAbortedError", message: "stopped by the operator" } },
      ),
    ])
    const probe = mount(() => <Probe busy={() => false} state={() => state} />)

    expect(text(probe.root)).toBe("")
    probe.dispose()
  })
})

/**
 * Les deux projections sont **pures** : aucune horloge lue, l'ancre et la visibilité se déduisent des
 * seules données du fil. C'est ce qui rend `AC-1`…`AC-6` rejouables sans faux minuteur.
 */
describe("D-0035 — projections pures du tour", () => {
  test("turnStartedAt : réponse en cours, sinon demande en cours, sinon rien", () => {
    // (a) une réponse est en cours : sa date, jamais celle de la demande précédente.
    expect(turnStartedAt([user("u1", -60_000), assistant("a1", -12_000)])).toBe(-12_000)
    // Le repli `startedAt` prend le relais quand `created` manque sur le message assistant.
    expect(turnStartedAt([user("u1", -60_000), assistant("a1", undefined)])).toBe(undefined)
    const stepOnly = { id: "a1", role: "assistant" as const, parts: [step(-7_000)] }
    expect(turnStartedAt([user("u1", -60_000), stepOnly])).toBe(-7_000)
    // (b) tour pas encore répondu : la demande en cours.
    expect(turnStartedAt([user("u1", -3_000)])).toBe(-3_000)
    // D-0036 : l'ancre est le **premier** assistant du tour, fini ou non — elle ne repart pas sur une
    // itération suivante. Un tour fini ne s'affiche pas, mais sa date reste celle de son premier mot.
    expect(turnStartedAt([user("u1", -60_000), assistant("a1", -50_000, { completed: -40_000 })])).toBe(-50_000)
    // Deux itérations : c'est la **première** qui date le tour, jamais la seconde (F-V35-3).
    expect(
      turnStartedAt([
        user("u1", -60_000),
        assistant("a1", -50_000, { completed: -45_000 }),
        assistant("a2", -8_000),
      ]),
    ).toBe(-50_000)
    // (c) rien : aucune invention.
    expect(turnStartedAt([])).toBeUndefined()
    expect(turnStartedAt([assistant("a1", undefined, { completed: -40_000 })])).toBeUndefined()
  })

  test("turnInProgress : ouvert tant que la réponse n'a pas completed, ou sur envoi utilisateur", () => {
    expect(turnInProgress([user("u1", 0), assistant("a1", 0)])).toBe(true)
    expect(turnInProgress([user("u1", 0)])).toBe(true)
    expect(turnInProgress([user("u1", 0), assistant("a1", 0, { completed: 5 })])).toBe(false)
    expect(turnInProgress([])).toBe(false)
  })
})

/**
 *
 * Cause reproduite : `createLiveClock` recrée son intervalle à chaque passage de `active` à vrai
 * (`runtime.ts:83-89`) ; quand il bat plus vite que la seconde, le minuteur meurt avant d'avoir tiré.
 * L'heure relue est donc en retard de tout le battement, puis saute.
 */
describe("horloge — le ticker survit au battement", () => {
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
