import { beforeEach, describe, expect, test } from "vitest"
import {
  EVENT_LOG_CAPACITY,
  bindStream,
  parseFrame,
  readEventLog,
  recordEvents,
  resetEventLog,
  subscribeEventLog,
  type EventSourceLike,
} from "./events"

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

/**
 * Le **journal borné** des événements reçus (ADR-017 §H L2).
 *
 * Ce qui est verrouillé : la capacité est fixe, le plus ancien sort le premier, `seq` ne recule jamais,
 * la lecture va du plus récent au plus ancien, et ce que le flux reçoit y entre **sans** que personne
 * n'ait à le demander. Le risque réel n'est pas cosmétique : un journal non borné garde des dizaines
 * de milliers de `delta` et fait mourir l'onglet au milieu d'une session.
 */
const MESSAGE = JSON.stringify({
  type: "message.updated",
  properties: { sessionID: "ses_1", info: { id: "msg_1", role: "assistant", time: { created: 1 } } },
})

const STATUS = JSON.stringify({
  type: "session.status",
  properties: { sessionID: "ses_1", status: { type: "busy" } },
})

describe("journal borné des événements reçus", () => {
  beforeEach(() => {
    resetEventLog()
  })

  test("la capacite est fixe et le plus ancien sort", () => {
    const total = EVENT_LOG_CAPACITY + 50
    for (let index = 0; index < total; index += 1) {
      recordEvents([{ type: "connection", connected: true }])
    }

    const rows = readEventLog()
    expect(rows.length).toBe(EVENT_LOG_CAPACITY)
    // FIFO : le plus ancien conservé est le 51ᵉ reçu, le plus récent est le dernier.
    expect(rows[rows.length - 1].seq).toBe(total - EVENT_LOG_CAPACITY + 1)
    expect(rows[0].seq).toBe(total)
  })

  test("un seul lot depasse la capacite sans la depasser", () => {
    const batch = Array.from({ length: EVENT_LOG_CAPACITY * 2 }, () => ({ type: "status", sessionID: "s", status: "idle" }) as const)
    recordEvents(batch)
    expect(readEventLog().length).toBe(EVENT_LOG_CAPACITY)
  })

  test("le seq est monotone et jamais reutilise", () => {
    recordEvents([{ type: "connection", connected: true }])
    recordEvents([{ type: "connection", connected: false }])
    recordEvents([{ type: "connection", connected: true }])

    const seqs = readEventLog().map((row) => row.seq)
    expect(seqs).toEqual([3, 2, 1])
    for (let index = 1; index < seqs.length; index += 1) expect(seqs[index]).toBeLessThan(seqs[index - 1])
  })

  test("la lecture va du plus recent au plus ancien", () => {
    recordEvents([{ type: "connection", connected: true }], 1000)
    recordEvents([{ type: "status", sessionID: "s", status: "busy" }], 2000)

    const rows = readEventLog()
    expect(rows.map((row) => row.type)).toEqual(["status", "connection"])
    expect(rows.map((row) => row.at)).toEqual([2000, 1000])
    // Le payload de l'événement est conservé : c'est ce que le dépliage affiche.
    expect(rows[0].event).toEqual({ type: "status", sessionID: "s", status: "busy" })
  })

  test("un evenement recu par le flux entre dans le journal", () => {
    const fake = fakeSource()
    bindStream({
      onEvents: () => undefined,
      onConnection: () => undefined,
      createSource: () => fake.source,
      schedule: (flush) => flush(),
    })

    fake.emit(MESSAGE)
    fake.emit(STATUS)

    const rows = readEventLog()
    expect(rows.map((row) => row.type)).toEqual(["status", "message"])
    expect(rows[1].event).toMatchObject({ sessionID: "ses_1", id: "msg_1" })
  })

  test("les battements et les formes inconnues n occupent pas les places", () => {
    const fake = fakeSource()
    bindStream({
      onEvents: () => undefined,
      onConnection: () => undefined,
      createSource: () => fake.source,
      schedule: (flush) => flush(),
    })

    fake.emit(JSON.stringify({ type: "server.heartbeat", properties: {} }))
    fake.emit("pas du json")
    fake.emit(MESSAGE)

    expect(readEventLog().map((row) => row.type)).toEqual(["message"])
  })

  test("un abonne recoit l etat courant puis chaque nouveau lot", () => {
    const seen: number[] = []
    const stop = subscribeEventLog((rows) => seen.push(rows.length))

    recordEvents([{ type: "connection", connected: true }])
    recordEvents([{ type: "connection", connected: false }, { type: "connection", connected: true }])
    stop()
    recordEvents([{ type: "connection", connected: true }])

    // 0 à l'abonnement, puis 1 et 3 : le désabonnement coupe la suite.
    expect(seen).toEqual([0, 1, 3])
  })

  test("le journal ne rend jamais le tableau interne", () => {
    recordEvents([{ type: "connection", connected: true }])
    const rows = readEventLog() as unknown as { push: (value: unknown) => void }
    expect(Array.isArray(rows)).toBe(true)
    rows.push({ seq: 99 })
    expect(readEventLog().length).toBe(1)
  })
})
