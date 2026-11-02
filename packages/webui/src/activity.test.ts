import { describe, expect, test } from "vitest"
import {
  activitiesFromStatus,
  activityLabel,
  activityOf,
  applyStatus,
  blockedSessions,
  isActive,
  isRunning,
  serverActivity,
} from "./activity"

/**
 * Le vocabulaire d'état (ADR-012), tenu par des tests.
 *
 * Ce qui est vérifié ici n'est pas du rendu : c'est la **règle de fusion**. Un état faux est pire
 * que pas d'état — il apprend à ignorer l'indicateur. Les cas nommés sont donc ceux qui produisent
 * un mensonge : un `idle` manqué, une ligne illisible, une demande encore en attente.
 */

describe("serverActivity", () => {
  test("les trois valeurs du serveur passent telles quelles", () => {
    expect(serverActivity("busy")).toBe("busy")
    expect(serverActivity("retry")).toBe("retry")
    expect(serverActivity("idle")).toBe("idle")
  })

  test("une valeur inconnue retombe sur le repos", () => {
    // Le serveur ne connaît que trois états (`session/status.ts:5–27`). Toute autre valeur est une
    // forme qu'on ne sait pas lire : la traiter comme du travail ferait clignoter une session finie.
    expect(serverActivity(undefined)).toBe("idle")
    expect(serverActivity("paused")).toBe("idle")
    expect(serverActivity(42)).toBe("idle")
  })
})

describe("activitiesFromStatus", () => {
  test("lit la carte complète, toutes sessions, pas seulement l'active", () => {
    const activities = activitiesFromStatus({
      ses_a: { type: "busy" },
      ses_b: { type: "idle" },
      ses_c: { type: "retry", attempt: 2, message: "rate limited", next: 5000 },
    })
    // C'est le cœur du défaut corrigé : `GET /session/status` porte **déjà** tout, et l'ancien code
    // n'en retenait qu'une clé (`activityFromStatus(data, active())`).
    expect(Object.keys(activities).sort()).toEqual(["ses_a", "ses_b", "ses_c"])
    expect(activities.ses_a).toBe("busy")
    expect(activities.ses_c).toBe("retry")
  })

  test("ignore une entrée illisible plutôt que d'inventer un repos", () => {
    const activities = activitiesFromStatus({ ses_a: null, ses_b: {}, ses_c: { type: "busy" } })
    expect(activities).toEqual({ ses_c: "busy" })
  })

  test("une charge qui n'est pas un objet rend une carte vide", () => {
    expect(activitiesFromStatus(undefined)).toEqual({})
    expect(activitiesFromStatus("200 OK")).toEqual({})
  })
})

describe("applyStatus", () => {
  const base = { ses_a: "busy" as const }

  test("une transition remplace l'état de la session visée", () => {
    expect(applyStatus(base, "ses_b", "busy")).toEqual({ ses_a: "busy", ses_b: "busy" })
  })

  test("un `idle` remet la session au repos", () => {
    // Le cas qui produisait un écran bloqué sur « travail en cours » quand l'événement était manqué.
    expect(applyStatus(base, "ses_a", "idle")).toEqual({ ses_a: "idle" })
  })

  test("sans changement, la même référence est rendue", () => {
    // Comparer les références évite un rendu par delta : le serveur émet des dizaines
    // d'événements par tour, seule la transition doit compter.
    expect(applyStatus(base, "ses_a", "busy")).toBe(base)
  })

  test("un événement sans identifiant ne change rien", () => {
    expect(applyStatus(base, undefined, "busy")).toBe(base)
  })
})

describe("blockedSessions", () => {
  test("une permission et une question bloquent chacune leur session", () => {
    const blocked = blockedSessions([{ sessionID: "ses_a" }], [{ sessionID: "ses_b" }])
    expect([...blocked].sort()).toEqual(["ses_a", "ses_b"])
  })

  test("plusieurs demandes sur la même session ne la comptent qu'une fois", () => {
    const blocked = blockedSessions([{ sessionID: "ses_a" }, { sessionID: "ses_a" }], [])
    expect(blocked.size).toBe(1)
  })

  test("sans demande, rien n'est bloqué", () => {
    expect(blockedSessions([], []).size).toBe(0)
  })
})

describe("activityOf", () => {
  const base = { ses_busy: "busy" as const, ses_retry: "retry" as const }

  test("blocked prime sur ce que dit le serveur", () => {
    // Un agent qui attend une permission est encore `busy` côté serveur : il n'a pas fini, il est
    // arrêté. Afficher `busy` cacherait le seul état qui demande une action.
    expect(activityOf(base, new Set(["ses_busy"]), "ses_busy")).toBe("blocked")
  })

  test("une session absente de la carte est au repos", () => {
    expect(activityOf(base, new Set(), "ses_inconnue")).toBe("idle")
  })

  test("sans session ouverte, l'état est le repos", () => {
    expect(activityOf(base, new Set(), undefined)).toBe("idle")
  })
})

describe("les prédicats et le libellé", () => {
  test("retry compte comme du travail, blocked non", () => {
    expect(isRunning("busy")).toBe(true)
    expect(isRunning("retry")).toBe(true)
    // `blocked` n'est pas du travail de l'agent : il attend. Le fil ne doit pas tourner.
    expect(isRunning("blocked")).toBe(false)
    expect(isRunning("idle")).toBe(false)
  })

  test("tout sauf le repos mérite une marque dans le rail", () => {
    expect(isActive("busy")).toBe(true)
    expect(isActive("retry")).toBe(true)
    expect(isActive("blocked")).toBe(true)
    expect(isActive("idle")).toBe(false)
  })

  test("chaque état actif a un libellé, le repos n'en a pas", () => {
    expect(activityLabel("busy")).toBeTruthy()
    expect(activityLabel("retry")).toBeTruthy()
    expect(activityLabel("blocked")).toBe("waiting for you")
    expect(activityLabel("idle")).toBeUndefined()
  })
})
