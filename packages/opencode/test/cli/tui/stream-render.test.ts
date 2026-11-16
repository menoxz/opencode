import { describe, expect, test } from "bun:test"
import { needsStreamRefresh } from "@/cli/cmd/tui/util/stream-render"

describe("needsStreamRefresh", () => {
  test("un bloc en cours de stream a besoin d'un rafraîchissement", () => {
    expect(needsStreamRefresh({ time: { start: 1 } })).toBe(true)
  })

  test("un bloc terminé n'en a plus besoin (le timer doit mourir)", () => {
    expect(needsStreamRefresh({ time: { start: 1, end: 2 } })).toBe(false)
  })

  test("un bloc synthétique sans time n'en a jamais besoin", () => {
    expect(needsStreamRefresh({})).toBe(false)
  })
})
