import { createRoot, createSignal } from "solid-js"
import { afterEach, describe, expect, test, vi } from "vitest"
import { createStreamingText } from "./streaming-text"

/**
 * La cadence du rendu Markdown pendant un stream.
 *
 * Défaut du 2026-11-11 : le texte passait par deux régimes (préfixe rendu, queue brute), donc le même
 * texte changeait d'aspect en cours d'écriture. La parade est une seule voie de rendu, bornée en cadence
 * pour ne pas re-parser à chaque token — ce que ces tests tiennent : une valeur par fenêtre pendant le
 * stream, aucune latence au repos.
 *
 * `flush()` est nécessaire : Solid exécute un effet au tour suivant, donc une écriture de signal ne se
 * voit pas dans la même microtâche. Sans ce vidage, on assiée sur un état que l'effet n'a pas encore lu.
 */
const flush = () => new Promise<void>((resolve) => queueMicrotask(resolve))

describe("createStreamingText", () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  test("une valeur par fenêtre pendant le stream, la dernière valeur au repos", async () => {
    vi.useFakeTimers()
    const root = createRoot((dispose) => {
      const [text, setText] = createSignal("a")
      const [live, setLive] = createSignal(true)
      const shown = createStreamingText(
        () => text(),
        () => live(),
        80,
      )
      return { text, setText, live, setLive, shown, dispose }
    })
    const { setText, setLive, shown, dispose } = root
    await flush()

    expect(shown()).toBe("a")

    setText("ab")
    await flush()
    // Pendant la fenêtre, la valeur affichée n'a pas bougé : c'est le throttle.
    expect(shown()).toBe("a")

    vi.advanceTimersByTime(80)
    expect(shown()).toBe("ab")

    // Au repos, aucune latence : la valeur est exacte dès l'écriture.
    setLive(false)
    setText("abc")
    await flush()
    expect(shown()).toBe("abc")

    dispose()
  })

  test("un delta pendant la fenêtre ne perd pas la dernière valeur", async () => {
    vi.useFakeTimers()
    const root = createRoot((dispose) => {
      const [text, setText] = createSignal("a")
      const shown = createStreamingText(
        () => text(),
        () => true,
        80,
      )
      return { setText, shown, dispose }
    })
    const { setText, shown, dispose } = root
    await flush()

    setText("ab")
    await flush()
    setText("abc")
    await flush()
    vi.advanceTimersByTime(80)
    expect(shown()).toBe("abc")

    dispose()
  })
})
