import { describe, expect, test } from "bun:test"
import {
  SESSION_MAX_AGE_DAYS,
  addDirectory,
  removeDirectory,
  folderKey,
  createSingleFlight,
  isRecentSession,
  mergeSessions,
  pendingDirectories,
  sessionAgeCutoff,
  shouldRebootstrapOnReconnect,
  watchedDirectories,
} from "./session-scope"

describe("session scope", () => {
  test("bounds the listing to no age at all: every session of a folder is listed", () => {
    const now = 1_700_000_000_000
    const cutoff = sessionAgeCutoff(now)
    // `0` is the epoch, which the server reads as "no `start` filter": the whole history is asked for.
    expect(cutoff).toBe(0)
    expect(SESSION_MAX_AGE_DAYS).toBe(0)

    // Nothing is dropped at that bound — a session from years ago and one from now both stay.
    expect(isRecentSession({ time: { updated: 1 } }, cutoff)).toBe(true)
    expect(isRecentSession({ time: { updated: now } }, cutoff)).toBe(true)

    // The bound is still computable, so a caller that wants a window can ask for one.
    expect(now - sessionAgeCutoff(now, 7)).toBe(7 * 24 * 60 * 60 * 1000)
    expect(now - sessionAgeCutoff(now, 30)).toBe(30 * 24 * 60 * 60 * 1000)
  })

  test("adds a folder to the watched list, refusing duplicates and empty input", () => {
    expect(addDirectory([], "C:\\work\\a")).toEqual(["C:\\work\\a"])
    expect(addDirectory(["C:\\work\\a"], "C:\\work\\b")).toEqual(["C:\\work\\a", "C:\\work\\b"])
    // The same folder twice, whatever the casing, and a blank path, change nothing.
    expect(addDirectory(["C:\\work\\a"], "c:\\WORK\\A")).toEqual(["C:\\work\\a"])
    expect(addDirectory(["C:\\work\\a"], "   ")).toEqual(["C:\\work\\a"])
  })

  test("removes a folder from the watched list, so it can leave the view it was added to", () => {
    expect(removeDirectory(["C:\\work\\a", "C:\\work\\b"], "C:\\work\\a")).toEqual(["C:\\work\\b"])
    expect(removeDirectory(["C:\\work\\a"], "C:\\WORK\\A")).toEqual([])
    expect(removeDirectory(["C:\\work\\a"], "C:\\work\\b")).toEqual(["C:\\work\\a"])
  })

  test("watches the current folder plus the added ones, without repeating the current folder", () => {
    expect(watchedDirectories("C:\\work\\a", [])).toEqual(["C:\\work\\a"])
    expect(watchedDirectories("C:\\work\\a", ["C:\\work\\b"])).toEqual(["C:\\work\\a", "C:\\work\\b"])
    // Adding the folder already open is a no-op, not a duplicate the list would show twice.
    expect(watchedDirectories("C:\\work\\a", ["C:\\work\\a"])).toEqual(["C:\\work\\a"])
    expect(watchedDirectories(undefined, ["C:\\work\\b"])).toEqual(["C:\\work\\b"])
  })

  test("an explicit window still behaves like a window, for callers that ask for one", () => {
    const now = 1_700_000_000_000
    const week = 7 * 24 * 60 * 60 * 1000
    const cutoff = sessionAgeCutoff(now, 7)

    // Exactly on the bound: kept. One millisecond older: gone. The pair is what proves the rule
    // is the stated one and not an off-by-one in either direction.
    expect(isRecentSession({ time: { updated: cutoff } }, cutoff)).toBe(true)
    expect(isRecentSession({ time: { updated: cutoff - 1 } }, cutoff)).toBe(false)
    expect(isRecentSession({ time: { updated: now - week } }, cutoff)).toBe(true)
    expect(isRecentSession({ time: { updated: now - week - 1 } }, cutoff)).toBe(false)
  })

  test("a bootstrap-style merge never drops sessions that came from another folder", () => {
    // Bootstrap reads the launch folder alone; the added folder's sessions are already in the store.
    const fromAddedFolder = [{ id: "a", directory: "C:\\work\\added" }]
    const launchPage = [{ id: "b", directory: "C:\\work\\launch" }]

    // Replacing the store with the launch page would empty the added folder: the merge keeps both.
    expect(mergeSessions(fromAddedFolder, launchPage).map((session) => session.id)).toEqual(["a", "b"])
  })

  test("a merge collapses duplicate ids and keeps the result sorted by id", () => {
    const existing = [
      { id: "b", title: "stale" },
      { id: "a", title: "a" },
    ]
    const page = [
      { id: "c", title: "c" },
      { id: "b", title: "fresh" },
    ]

    const merged = mergeSessions(existing, page)
    // Sorted because the store binary-searches by id.
    expect(merged.map((session) => session.id)).toEqual(["a", "b", "c"])
    // One entry per id, and the freshly read page wins.
    expect(merged.filter((session) => session.id === "b")).toHaveLength(1)
    expect(merged.find((session) => session.id === "b")?.title).toBe("fresh")
  })

  test("clearing the read marks makes a rehydrate read an already-read folder again", () => {
    const loaded = new Set([folderKey("C:\\work\\added")])
    const current = "C:\\work\\launch"
    const added = ["C:\\work\\added"]

    // While the mark stands, the folder is already read and the pass leaves it alone.
    expect(pendingDirectories(loaded, current, added)).toEqual([])

    // The reset (`forgetReadFolders` clears this set): the folder is pending again, so the rehydrate
    // after a disposal reads it instead of leaving it at zero sessions.
    loaded.clear()
    expect(pendingDirectories(loaded, current, added)).toEqual(["C:\\work\\added"])

    // The launch folder is never in the pending set, marked or not.
    expect(pendingDirectories(new Set<string>(), current, ["C:\\work\\launch"])).toEqual([])
  })

  // Un appel qui arrive pendant une passe ne doit pas recevoir une passe commencee avant lui : il
  // en demande une seule de plus, partagee par tous les appelants en attente.
  test("une passe en vol est suivie d'une seule relance, partagee", async () => {
    let runs = 0
    let release: (() => void) | undefined
    const gate = () =>
      new Promise<void>((resolve) => {
        release = resolve
      })
    const call = createSingleFlight(async () => {
      runs += 1
      if (runs === 1) await gate()
    })

    const first = call()
    const second = call()
    const third = call()
    expect(runs).toBe(1)

    release?.()
    await Promise.all([first, second, third])
    expect(runs).toBe(2)
  })

  test("un appelant tardif est servi par la passe suivante, jamais par celle en cours", async () => {
    const order: string[] = []
    const call = createSingleFlight(async () => {
      order.push("run")
      if (order.filter((entry) => entry === "run").length === 1) {
        await new Promise<void>((resolve) => setTimeout(resolve, 1))
      }
    })

    const early = call()
    const late = call().then(() => order.push("late"))
    await Promise.all([early, late])
    expect(order).toEqual(["run", "run", "late"])
  })

  test("une passe qui echoue ne bloque pas les appels suivants", async () => {
    let runs = 0
    const call = createSingleFlight(async () => {
      runs += 1
      if (runs === 1) throw new Error("premiere passe en echec")
    })

    await call().catch(() => undefined)
    await call()
    expect(runs).toBe(2)
  })

  test("relit l'etat sur une reconnexion, pas sur la premiere connexion", () => {
    // Premiere connexion (aucun precedent) : le bootstrap du montage vient de lire l'etat.
    expect(shouldRebootstrapOnReconnect(undefined, 1)).toBe(false)
    // Le flux se rouvre apres une coupure ou un redemarrage a chaud : l'etat peut etre perime.
    expect(shouldRebootstrapOnReconnect(0, 1)).toBe(true)
    // Un signal qui ne bouge pas ne declenche rien.
    expect(shouldRebootstrapOnReconnect(2, 2)).toBe(false)
  })
})
