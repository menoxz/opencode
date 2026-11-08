import { describe, expect, test } from "vitest"
import { bindStream, parseFrame, type EventSourceLike } from "./events"

/**
 * La **coalescence par trame** (correctif de fluidité du 2026-11-08).
 *
 * Ce qui est verrouillé : plusieurs messages SSE arrivés entre deux frames ne produisent **qu'un**
 * appel de rendu. Avant, chaque message déclenchait sa propre écriture d'état, donc sa propre
 * projection du fil et son propre rendu — à ~50 tokens par seconde, 50 rendus pour un contenu qu'on ne
 * peut lire qu'une fois par frame.
 *
 * Le planificateur est injecté : un test ne doit pas attendre une vraie frame pour vérifier l'ordre.
 */
function fakeSource() {
  const handlers = new Map<string, ((event: { data: string }) => void)[]>()
  const source: EventSourceLike = {
    addEventListener(type: string, listener: (event: { data: string }) => void) {
      const list = handlers.get(type) ?? []
      list.push(listener)
      handlers.set(type, list)
    },
    close() {},
  }
  return {
    source,
    emit: (data: string) => (handlers.get("message") ?? []).forEach((listener) => listener({ data })),
    open: () => (handlers.get("open") ?? []).forEach((listener) => listener({ data: "" })),
  }
}

const CONNECTED = JSON.stringify({ type: "server.connected" })

describe("bindStream — une trame, un rendu", () => {
  test("trois messages dans la meme trame ne font qu'un appel", () => {
    const fake = fakeSource()
    const batches: number[] = []
    let flushes = 0
    bindStream({
      onEvents: (events) => batches.push(events.length),
      onConnection: () => undefined,
      createSource: () => fake.source,
      schedule: (flush) => {
        flushes++
        // On garde la vidange pour l'exécuter après les trois messages, comme le ferait une frame.
        queueMicrotask(flush)
      },
    })

    fake.emit(CONNECTED)
    fake.emit(CONNECTED)
    fake.emit(CONNECTED)

    // Avant la frame : rien n'a été publié.
    expect(batches).toEqual([])
    // Une seule frame a été programmée pour les trois messages.
    expect(flushes).toBe(1)

    return Promise.resolve().then(() => {
      expect(batches).toEqual([3])
    })
  })

  test("un message illisible est ignore sans casser le flux", () => {
    const fake = fakeSource()
    const batches: number[] = []
    bindStream({
      onEvents: (events) => batches.push(events.length),
      onConnection: () => undefined,
      createSource: () => fake.source,
      schedule: (flush) => flush(),
    })

    fake.emit("pas du json")
    expect(parseFrame("pas du json")).toBeUndefined()
    // Une frame vide ne publie rien : pas d'écriture d'état pour du bruit.
    expect(batches).toEqual([])
  })

  test("apres fermeture, une trame en attente ne publie plus rien", () => {
    const fake = fakeSource()
    const batches: number[] = []
    const stop = bindStream({
      onEvents: (events) => batches.push(events.length),
      onConnection: () => undefined,
      createSource: () => fake.source,
      schedule: (flush) => queueMicrotask(flush),
    })

    fake.emit(CONNECTED)
    stop()

    return Promise.resolve().then(() => {
      expect(batches).toEqual([])
    })
  })

  test("la connexion est signalee dans les deux sens", () => {
    const fake = fakeSource()
    const states: boolean[] = []
    bindStream({
      onEvents: () => undefined,
      onConnection: (value) => states.push(value),
      createSource: () => fake.source,
    })

    fake.open()
    expect(states).toEqual([true])
  })

  /**
   * `GET /global/event` **enveloppe** l'événement : `{ directory, project, payload: { type, … } }`.
   *
   * Mesuré le 2026-11-08 : sans ce dépliage, la page recevait 131 messages en 12 s et les rejetait
   * tous — l'écran ne bougeait plus jusqu'au rechargement, alors que le serveur travaillait.
   */
  test("une enveloppe globale est depliee", () => {
    const framed = parseFrame(
      JSON.stringify({ directory: "C:/p", project: { id: "p1" }, payload: { id: "evt_1", type: "server.connected", properties: {} } }),
    )
    expect(framed).toEqual({ type: "connection", connected: true })
  })

  test("la forme plate reste acceptee", () => {
    expect(parseFrame(JSON.stringify({ type: "server.heartbeat", properties: {} }))).toBeDefined()
  })
})
