/**
 * Tests for the skill watcher event classification (see the `watchEventKey` helper).
 *
 * Run: bun test src/skill/watcher.test.ts
 */
import { describe, expect, test } from "bun:test"
import fs from "fs"
import os from "os"
import path from "path"
import { catalogFingerprint, watchEventKey, type WatchTarget } from "./index"

const root: WatchTarget = { dir: path.join(path.sep, "config", "opencodev2"), container: false }
const container: WatchTarget = { dir: path.join(path.sep, "config", "opencodev2", "skills"), container: true }

describe("skill watcher events", () => {
  test("a container target reloads on any change inside it", () => {
    expect(watchEventKey(container, "my-skill")).toBe(container.dir)
    expect(watchEventKey(container, "SKILL.md")).toBe(container.dir)
    expect(watchEventKey(container, undefined)).toBe(container.dir)
  })

  test("a root target reloads on the bare container entry a recursive watch reports", () => {
    // The regression: a change inside `<root>/skills/<name>/SKILL.md` reached the callback as the
    // bare first-level entry `skills`, which no file filter matched, so the catalog never reloaded.
    expect(watchEventKey(root, "skills")).toBe(path.join(root.dir, "skills"))
    expect(watchEventKey(root, "skill")).toBe(path.join(root.dir, "skill"))
  })

  test("a root target reloads on a nested path when the runtime reports one", () => {
    expect(watchEventKey(root, path.join("skills", "my-skill"))).not.toBeNull()
    expect(watchEventKey(root, path.join("skills", "my-skill", "SKILL.md"))).not.toBeNull()
    expect(watchEventKey(root, path.join("skills", "synced", "9f3e", "SKILL.md"))).not.toBeNull()
  })

  test("a root target reloads on skill and config files at its surface", () => {
    expect(watchEventKey(root, "SKILL.md")).toBe(path.join(root.dir, "SKILL.md"))
    expect(watchEventKey(root, "opencode.jsonc")).toBe(path.join(root.dir, "opencode.jsonc"))
    expect(watchEventKey(root, "opencode.json")).toBe(path.join(root.dir, "opencode.json"))
    expect(watchEventKey(root, undefined)).toBe(root.dir)
  })

  test("a root target ignores unrelated writes", () => {
    // Otherwise every SQLite checkpoint would rebuild the whole catalog.
    expect(watchEventKey(root, "memory.sqlite-wal")).toBeNull()
    expect(watchEventKey(root, "eval.sqlite-wal")).toBeNull()
    expect(watchEventKey(root, "themes")).toBeNull()
    expect(watchEventKey(root, path.join("skills-backup", "notes.md"))).toBeNull()
  })
})

describe("skill catalog fingerprint", () => {
  /** Two catalog files in a scratch directory, so the test owns size and mtime. */
  function catalog() {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "skill-fingerprint-"))
    const first = path.join(dir, "one", "SKILL.md")
    const second = path.join(dir, "two", "SKILL.md")
    fs.mkdirSync(path.dirname(first), { recursive: true })
    fs.mkdirSync(path.dirname(second), { recursive: true })
    fs.writeFileSync(first, "---\nname: one\n---\nbody\n")
    fs.writeFileSync(second, "---\nname: two\n---\nbody\n")
    return { dir, matches: [first, second] }
  }

  test("an unchanged catalog keeps its fingerprint", () => {
    // This is what stops an event nobody asked for from bumping the revision, and with it the
    // prompt injection cache: 9619 reloads in 19 h on an idle machine, 0 cache hits on 175 steps.
    const { matches } = catalog()
    expect(catalogFingerprint(matches)).toBe(catalogFingerprint(matches))
  })

  test("a real edit changes the fingerprint", () => {
    const { matches } = catalog()
    const before = catalogFingerprint(matches)
    fs.appendFileSync(matches[0]!, "one more line\n")
    expect(catalogFingerprint(matches)).not.toBe(before)
  })

  test("a deleted file changes the fingerprint", () => {
    const { matches } = catalog()
    const before = catalogFingerprint(matches)
    fs.rmSync(path.dirname(matches[1]!), { recursive: true, force: true })
    expect(catalogFingerprint(matches)).not.toBe(before)
  })

  test("the order the scan reports files in does not matter", () => {
    const { matches } = catalog()
    expect(catalogFingerprint(matches)).toBe(catalogFingerprint([...matches].reverse()))
  })
})
