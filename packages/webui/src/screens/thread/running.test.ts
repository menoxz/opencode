import { createRoot } from "solid-js"
import { afterEach, describe, expect, test, vi } from "vitest"
import { createSessionRunning } from "./running"

/**
 * L'état « en cours » d'une session — la mécanique qui décide du bouton d'arrêt du compositeur et de
 * l'animation de la ligne dans le rail.
 *
 * Deux sources, et c'est le défaut du 2026-11-11 qui impose de tenir les deux :
 *  - le **geste** : dès qu'un envoi part, l'utilisateur doit pouvoir arrêter, sans attendre un sondage ;
 *  - le **serveur** : `/session/status` reste la vérité quand un tour a été lancé ailleurs — mais il
 *    renvoie `{}` pendant un tour sur ce build, donc il ne peut pas être la seule source.
 */
const fetchBusySessionIds = vi.fn<() => Promise<Set<string>>>()
vi.mock("../../transport/session", () => ({
  fetchBusySessionIds: () => fetchBusySessionIds(),
}))

/** Solid exécute les effets au tour suivant : sans ce vidage on assiée sur un état non lu. */
const flush = () => new Promise<void>((resolve) => queueMicrotask(resolve))

function mount(subject: () => ReturnType<typeof createSessionRunning>) {
  return createRoot((dispose) => ({ ...subject(), dispose }))
}

afterEach(() => {
  vi.useRealTimers()
  fetchBusySessionIds.mockReset()
})

describe("createSessionRunning", () => {
  test("au repos, la session n'est pas occupée", async () => {
    fetchBusySessionIds.mockResolvedValue(new Set())
    const subject = mount(() => createSessionRunning(() => "ses_1", undefined, 2000))
    await flush()
    expect(subject.running()).toBe(false)
    subject.dispose()
  })

  test("un envoi porte l'état du premier instant jusqu'à sa fin, et prévient la coque", async () => {
    fetchBusySessionIds.mockResolvedValue(new Set())
    const changes: boolean[] = []
    const subject = mount(() => createSessionRunning(() => "ses_1", (active) => changes.push(active), 2000))
    await flush()

    let release = () => {}
    const pending = subject.run(() => new Promise<void>((resolve) => (release = resolve)))

    // Pas de `await` : le bouton d'arrêt doit exister **au geste**, c'est tout le correctif.
    expect(subject.running()).toBe(true)

    release()
    await pending
    expect(subject.running()).toBe(false)
    expect(changes).toEqual([true, false])
    subject.dispose()
  })

  test("le serveur peut signaler l'activité d'une session lancée ailleurs", async () => {
    vi.useFakeTimers()
    fetchBusySessionIds.mockResolvedValue(new Set(["ses_1"]))
    const subject = mount(() => createSessionRunning(() => "ses_1", undefined, 2000))
    await flush()
    expect(subject.running()).toBe(true)

    fetchBusySessionIds.mockResolvedValue(new Set())
    await vi.advanceTimersByTimeAsync(2000)
    expect(subject.running()).toBe(false)

    subject.dispose()
  })

  test("un statut illisible ne fait pas croire à une exécution", async () => {
    fetchBusySessionIds.mockRejectedValue(new Error("offline"))
    const subject = mount(() => createSessionRunning(() => "ses_1", undefined, 2000))
    await flush()
    expect(subject.running()).toBe(false)
    subject.dispose()
  })
})
