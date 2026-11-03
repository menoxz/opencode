import { describe, expect, test } from "vitest"
import {
  archiveRows,
  archiveSummary,
  archiveTotals,
  foldersLabel,
  formatSpan,
  nameFromKey,
  sessionsLabel,
  type ArchiveSource,
} from "./archived"

/**
 * L'archive, tenue par des cas réels : une clé qui résout, une clé qui ne résout plus, deux clés pour
 * la même entrée, et des âges aux bornes de l'échelle.
 */

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
const now = 1_800_000_000_000

const source = (id: string, name: string, path: string, sessions: { id: string; updatedAt: number }[]): ArchiveSource => ({
  id,
  name,
  path,
  sessions: sessions.map((session) => ({ ...session, title: session.id })),
})

describe("nameFromKey", () => {
  test("le dernier segment, quel que soit le séparateur", () => {
    expect(nameFromKey("c:/jeanluc/opencode-fork")).toBe("opencode-fork")
    expect(nameFromKey("c:\\jeanluc\\boutik")).toBe("boutik")
    expect(nameFromKey("c:/jeanluc/boutik/")).toBe("boutik")
    expect(nameFromKey("id:e4ff3001")).toBe("id:e4ff3001")
  })
})

describe("archiveRows", () => {
  test("rien d'archivé, rien à montrer", () => {
    expect(archiveRows([], [source("a", "a", "c:/a", [])])).toEqual([])
  })

  test("un dossier connu : nom, chemin, sessions triées, activité la plus récente", () => {
    const groups = [
      source("c:/work/alpha", "alpha", "C:/work/alpha", [
        { id: "s1", updatedAt: now - 3 * DAY },
        { id: "s2", updatedAt: now - 1 * HOUR },
      ]),
    ]
    const [row] = archiveRows(["c:/work/alpha"], groups)

    expect(row.key).toBe("c:/work/alpha")
    expect(row.name).toBe("alpha")
    expect(row.path).toBe("C:/work/alpha")
    expect(row.missing).toBe(false)
    expect(row.sessions.map((session) => session.id)).toEqual(["s2", "s1"])
    expect(row.lastActivity).toBe(now - 1 * HOUR)
  })

  test("une clé qui ne résout plus produit une ligne « missing », pas une ligne absente", () => {
    const rows = archiveRows(["c:/gone/old-project"], [])
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ key: "c:/gone/old-project", name: "old-project", missing: true, sessions: [] })
    expect(rows[0].lastActivity).toBeUndefined()
  })

  test("l'ordre est l'activité, et les introuvables passent en dernier", () => {
    const groups = [
      source("k-old", "old", "C:/old", [{ id: "s1", updatedAt: now - 40 * DAY }]),
      source("k-new", "new", "C:/new", [{ id: "s2", updatedAt: now - 1 * HOUR }]),
    ]
    const rows = archiveRows(["k-old", "k-gone", "k-new"], groups)
    expect(rows.map((row) => row.key)).toEqual(["k-new", "k-old", "k-gone"])
  })

  test("une clé en double ne produit qu'une ligne", () => {
    // Deux écritures concurrentes du même champ peuvent laisser un doublon dans le stockage.
    const rows = archiveRows(["k-a", "k-a"], [source("k-a", "a", "C:/a", [])])
    expect(rows).toHaveLength(1)
  })
})

describe("archiveTotals", () => {
  test("compte les dossiers et les sessions, séparément", () => {
    const rows = archiveRows(
      ["k-a", "k-b", "k-gone"],
      [
        source("k-a", "a", "C:/a", [{ id: "s1", updatedAt: now }]),
        source("k-b", "b", "C:/b", [
          { id: "s2", updatedAt: now },
          { id: "s3", updatedAt: now },
        ]),
      ],
    )
    expect(archiveTotals(rows)).toEqual({ folders: 3, sessions: 3 })
  })
})

describe("les libellés", () => {
  test("le singulier n'est pas « 1 sessions »", () => {
    expect(sessionsLabel(1)).toBe("1 session")
    expect(sessionsLabel(0)).toBe("0 sessions")
    expect(sessionsLabel(32)).toBe("32 sessions")
    expect(foldersLabel(1)).toBe("1 folder")
    expect(foldersLabel(4)).toBe("4 folders")
  })

  test("la synthèse dit l'état vide en clair", () => {
    expect(archiveSummary({ folders: 0, sessions: 0 })).toBe("Nothing archived")
    expect(archiveSummary({ folders: 2, sessions: 41 })).toBe("2 folders · 41 sessions")
  })
})

describe("formatSpan", () => {
  test("l'échelle en clair, à chaque borne", () => {
    expect(formatSpan(now, now)).toBe("just now")
    expect(formatSpan(now, now - 2 * MINUTE)).toBe("2 minutes ago")
    expect(formatSpan(now, now - 1 * HOUR)).toBe("1 hour ago")
    expect(formatSpan(now, now - 3 * DAY)).toBe("3 days ago")
    expect(formatSpan(now, now - 3 * 7 * DAY)).toBe("3 weeks ago")
    expect(formatSpan(now, now - 45 * DAY)).toBe("2 months ago")
    expect(formatSpan(now, now - 400 * DAY)).toBe("1 year ago")
  })

  test("un horodatage dans le futur ne dit pas « -3 minutes ago »", () => {
    expect(formatSpan(now, now + 5 * MINUTE)).toBe("just now")
  })
})
