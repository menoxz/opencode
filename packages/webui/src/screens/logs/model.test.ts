import { describe, expect, test } from "vitest"
import { filterRows } from "./filter"
import {
  LOG_PAYLOAD_LINES,
  eventLabel,
  eventSummary,
  logRows,
  logTime,
  logsCopy,
  type LogInput,
} from "./model"

/**
 * La projection de la vue `Logs` (ADR-017 §H L2, D-0023).
 *
 * Cinq choses, chacune réfutable : l'ordre (du plus ancien au plus récent), le filtre de lecture, le
 * résumé (une ligne, pas de JSON), l'identifiant (`seq`, stable), l'entrée sans type (ignorée, jamais
 * « undefined »), et le payload (conservé pour le dépliage, borné).
 */

const entry = (seq: number, type: string | undefined, event: unknown, at = 1000 + seq): LogInput => ({
  seq,
  at,
  type,
  event,
})

describe("logRows — l'ordre de lecture", () => {
  test("le plus recent est en bas, quel que soit l ordre recu", () => {
    const rows = logRows([
      entry(3, "status", { status: "idle" }),
      entry(1, "connection", { connected: true }),
      entry(2, "message", { role: "user", id: "m1" }),
    ])
    expect(rows.map((row) => row.seq)).toEqual([1, 2, 3])
  })

  test("l identifiant stable est le seq, et il n est pas recalcule", () => {
    const rows = logRows([entry(42, "connection", { connected: true }), entry(41, "connection", { connected: false })])
    expect(rows.map((row) => row.seq)).toEqual([41, 42])
    // Deux projections de la même entrée rendent le même identifiant : rien n'est tiré au hasard.
    expect(logRows([entry(41, "connection", { connected: true })])[0].seq).toBe(41)
  })

  test("le type technique et le seq restent sur la ligne, stables d une projection a l autre", () => {
    const [row] = logRows([entry(7, "permission-added", { request: { permission: "bash", patterns: ["npm test"] } })])
    expect(row.type).toBe("permission-added")
    expect(row.seq).toBe(7)
    expect(logRows([entry(7, "permission-added", { request: { permission: "bash", patterns: ["npm test"] } })])[0]).toEqual(row)
  })
})

describe("filterRows — ce que le filtre de l en-tete montre", () => {
  const journal: LogInput[] = [
    ...Array.from({ length: 10 }, (_, index) => entry(index + 1, "delta", { delta: `chunk ${index + 1}` })),
    entry(11, "message", { role: "assistant", id: "m11" }),
    entry(12, "message", { role: "user", id: "m12" }),
  ]

  test("Significant masque l echo de flux : 10 deltas + 2 messages -> 2 lignes", () => {
    const rows = filterRows(logRows(journal), "significant")
    expect(rows).toHaveLength(2)
    expect(rows.map((row) => row.seq)).toEqual([11, 12])
    expect(rows.every((row) => row.type !== "delta")).toBe(true)
  })

  test("All ne masque rien : les 12 lignes, toujours croissantes", () => {
    const rows = filterRows(logRows(journal), "all")
    expect(rows).toHaveLength(12)
    expect(rows.map((row) => row.seq)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])
  })

  test("le filtre ne modifie aucune ligne et ne touche pas a l entree", () => {
    const rows = logRows(journal)
    const before = rows.map((row) => row.seq)
    expect(filterRows(rows, "all").map((row) => row.seq)).toEqual(before)
    expect(rows.map((row) => row.seq)).toEqual(before)
  })
})

describe("logRows — ce que la ligne dit", () => {
  test("une entree sans type est ignoree plutot que rendue undefined", () => {
    const rows = logRows([
      entry(1, undefined, { connected: true }),
      entry(2, "", { connected: true }),
      entry(3, "connection", { connected: true }),
    ])
    expect(rows.map((row) => row.seq)).toEqual([3])
    expect(rows.every((row) => row.type.length > 0)).toBe(true)
    expect(rows.some((row) => row.label.includes("undefined"))).toBe(false)
  })

  test("le resume tient sur une ligne et ne contient aucun JSON", () => {
    const rows = logRows([
      entry(1, "message", { role: "user", id: "msg_1" }),
      entry(2, "part", { part: { kind: "text", text: "Bonjour\n\nle monde" } }),
      entry(3, "part", { part: { kind: "step", tool: "bash", title: "npm test" } }),
      entry(4, "status", { status: "busy" }),
      entry(5, "permission-added", { request: { permission: "bash", patterns: ["npm test"] } }),
    ])

    for (const row of rows) {
      expect(row.summary).not.toContain("{")
      expect(row.summary).not.toContain("}")
      expect(row.summary).not.toContain('"')
      expect(row.summary).not.toContain("\n")
    }
    expect(rows.map((row) => row.summary)).toEqual([
      "You · msg_1",
      "Text · Bonjour le monde",
      "bash · npm test",
      "Working",
      "bash · npm test",
    ])
  })

  test("le vocabulaire interne du harnais ne s affiche pas dans un resume", () => {
    // `busy` est le mot du serveur, pas celui de l'écran : l'état doit se lire « Working ».
    expect(eventSummary("status", { status: "busy" })).toBe("Working")
    for (const type of ["connection", "message", "status", "delta"]) {
      expect(eventLabel(type)).not.toMatch(/^(part|parts|token|tokens|busy|guard|injection)$/i)
    }
  })
})

describe("logRows — le payload", () => {
  test("le payload est conserve pour le depliage", () => {
    const event = { type: "message", sessionID: "ses_1", id: "m1", role: "assistant" }
    const [row] = logRows([entry(1, "message", event)])
    expect(JSON.parse(row.payload)).toEqual(event)
  })

  test("le payload est borne en lignes", () => {
    const big = { part: { kind: "text", text: Array.from({ length: 400 }, (_, index) => `ligne ${index}`).join("\n") } }
    const [row] = logRows([entry(1, "part", big)])
    const lines = row.payload.split("\n")
    expect(lines.length).toBeLessThanOrEqual(LOG_PAYLOAD_LINES + 1)
    expect(lines.at(-1)).toBe("…")
  })

  test("un evenement absent ne produit pas un payload illisible", () => {
    const [row] = logRows([entry(1, "connection", undefined)])
    expect(row.payload).toBe("")
    expect(row.summary).toBe("")
  })
})

describe("logTime", () => {
  test("rend une heure HH:MM:SS lisible, et rien pour une date absente", () => {
    expect(logTime(new Date(2026, 10, 20, 9, 5, 3).getTime())).toBe("09:05:03")
    expect(logTime(0)).toBe("")
    expect(logTime(Number.NaN)).toBe("")
  })
})

describe("la copie", () => {
  test("l etat vide se dit en anglais, sans jargon", () => {
    expect(logsCopy().empty).toBe("No events yet")
  })

  test("un type inconnu garde un libelle neutre", () => {
    expect(eventLabel("something-new")).toBe("Event")
  })
})
