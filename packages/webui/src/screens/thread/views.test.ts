import { describe, expect, test } from "vitest"
import { THREAD_VIEWS, isThreadView, nextView, viewCopy, type ThreadView } from "./views"

/**
 * La bascule de vue (ADR-017 §H L2) : **deux** états, et aucune route.
 *
 * Ce fichier tient la seule chose qui puisse casser sans bruit : un état inconnu qui remplacerait la
 * conversation par un panneau vide. Le reste — le montage, la disparition du journal au retour — est
 * tenu au DOM par `thread-ui.test.tsx`.
 */

describe("views — deux états, jamais trois", () => {
  test("Chat et Logs s'atteignent dans les deux sens", () => {
    expect(nextView("conversation", "logs")).toBe("logs")
    expect(nextView("logs", "conversation")).toBe("conversation")
  })

  test("une demande inconnue laisse la vue courante", () => {
    expect(nextView("logs", "detail")).toBe("logs")
    expect(nextView("conversation", undefined)).toBe("conversation")
    expect(nextView("conversation", null)).toBe("conversation")
    expect(nextView("conversation", 42)).toBe("conversation")
  })

  test("nextView ne produit jamais un troisième état", () => {
    const allowed: readonly ThreadView[] = ["conversation", "logs"]
    const requests: unknown[] = ["conversation", "logs", "detail", "", null, undefined, 0, {}, ["logs"]]

    for (const start of THREAD_VIEWS) {
      for (const requested of requests) {
        const next = nextView(start, requested)
        expect(allowed).toContain(next)
        // L'état rendu est toujours l'un des deux, et une demande valide est toujours honorée.
        if (isThreadView(requested)) expect(next).toBe(requested)
      }
    }
  })

  test("l'ordre d'affichage met la conversation en premier", () => {
    expect([...THREAD_VIEWS]).toEqual(["conversation", "logs"])
  })

  test("les deux libellés sont visibles et lisibles", () => {
    const copy = viewCopy()
    expect(copy.conversation).toBe("Chat")
    // D-0025 : la vue n'est plus un journal d'événements mais la piste d'audit de la session.
    expect(copy.logs).toBe("Audit")
    expect(copy.group.length).toBeGreaterThan(0)
  })
})
