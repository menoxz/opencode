import { describe, expect, test } from "bun:test"
import { mkdirSync, mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import * as path from "node:path"
import { createOwner, isHarnessDirectory } from "../../src/hotreload/owner"

function harness() {
  const callbacks = new Map<string, (name: string | null) => void>()
  const owner = createOwner({
    watchFactory: (dir, onEvent) => {
      callbacks.set(dir, onEvent)
      return { close: () => callbacks.delete(dir) } as never
    },
  })
  return { owner, callbacks }
}

describe("hotreload owner: armement automatique", () => {
  test("un sous-dossier de projet n'est plus surveille tout seul", () => {
    const root = mkdtempSync(path.join(tmpdir(), "hot-auto-"))
    const project = path.join(root, "projet")
    const sub = path.join(project, "rapport-validations")
    mkdirSync(sub, { recursive: true })
    const { owner, callbacks } = harness()
    owner.watch([project])
    callbacks.get(project)?.("rapport-validations")
    expect(owner.watched()).toEqual([project])
  })

  test("un sous-dossier de conteneur de harnais est arme", () => {
    const root = mkdtempSync(path.join(tmpdir(), "hot-auto-"))
    const skills = path.join(root, "skill")
    const foo = path.join(skills, "foo")
    mkdirSync(foo, { recursive: true })
    const { owner, callbacks } = harness()
    owner.watch([skills])
    callbacks.get(skills)?.("foo")
    expect(owner.watched()).toEqual([skills, foo].sort())
  })

  test("isHarnessDirectory distingue les deux", () => {
    expect(isHarnessDirectory("C:\\p\\.opencode\\skill\\foo")).toBe(true)
    expect(isHarnessDirectory("C:\\p\\.opencode\\agents\\x")).toBe(true)
    expect(isHarnessDirectory("C:\\p\\rapport-validations\\2026-10-13")).toBe(false)
  })

  test("le plafond refuse au-dela de 256 dossiers", () => {
    const root = mkdtempSync(path.join(tmpdir(), "hot-cap-"))
    const dirs = Array.from({ length: 260 }, (_, index) => {
      const dir = path.join(root, "d" + index)
      mkdirSync(dir)
      return dir
    })
    const { owner } = harness()
    owner.watch(dirs)
    expect(owner.watched().length).toBe(256)
  })
})
