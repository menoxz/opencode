import { describe, expect, test } from "bun:test"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import * as path from "node:path"
import { createOwner } from "../../src/hotreload/owner"

function harness() {
  const closed: string[] = []
  const owner = createOwner({
    watchFactory: (dir) =>
      ({
        close: () => closed.push(dir),
      }) as never,
  })
  return { owner, closed }
}

describe("hotreload owner: references", () => {
  test("deux registres partagent un dossier : le premier release ne ferme pas", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "hot-owner-"))
    const { owner, closed } = harness()
    owner.watch([dir])
    owner.watch([dir])
    expect(owner.watched()).toEqual([dir])
    owner.release([dir])
    expect(owner.watched()).toEqual([dir])
    expect(closed).toEqual([])
    owner.release([dir])
    expect(owner.watched()).toEqual([])
    expect(closed).toEqual([dir])
  })

  test("release sans watch ne ferme rien et ne jette pas", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "hot-owner-"))
    const { owner, closed } = harness()
    owner.release([dir])
    expect(closed).toEqual([])
  })

  test("unwatch reste une fermeture forcee, references comprises", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "hot-owner-"))
    const { owner, closed } = harness()
    owner.watch([dir])
    owner.watch([dir])
    owner.unwatch([dir])
    expect(owner.watched()).toEqual([])
    expect(closed).toEqual([dir])
    // Après fermeture forcée, une nouvelle référence rouvre proprement.
    owner.watch([dir])
    expect(owner.watched()).toEqual([dir])
    owner.release([dir])
    expect(owner.watched()).toEqual([])
  })

  test("un dossier inexistant n'est pas surveille", () => {
    const { owner } = harness()
    owner.watch([path.join(tmpdir(), "does-not-exist-" + Date.now())])
    expect(owner.watched()).toEqual([])
  })
})
