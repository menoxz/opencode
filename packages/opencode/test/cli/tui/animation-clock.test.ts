import { describe, expect, test } from "bun:test"
import { spinnerGlyphIndex } from "@/cli/cmd/tui/util/animation-clock"
import { adaptiveTargetFps } from "@/cli/cmd/tui/util/perf-governor"

describe("animation clock", () => {
  test("spinner glyph advances every 5 frames (80 ms) and wraps", () => {
    expect(spinnerGlyphIndex(0, 10)).toBe(0)
    expect(spinnerGlyphIndex(4, 10)).toBe(0)
    expect(spinnerGlyphIndex(5, 10)).toBe(1)
    expect(spinnerGlyphIndex(50, 10)).toBe(0)
    expect(spinnerGlyphIndex(53, 10)).toBe(0)
    expect(spinnerGlyphIndex(55, 10)).toBe(1)
  })
})

describe("perf governor", () => {
  test("drops to 30 fps above a 16 ms frame, returns to 60 under 8 ms", () => {
    expect(adaptiveTargetFps(60, 21)).toBe(30)
    expect(adaptiveTargetFps(30, 5)).toBe(60)
    expect(adaptiveTargetFps(60, 16)).toBe(60)
  })

  test("keeps the current cadence inside the hysteresis band and on bad input", () => {
    expect(adaptiveTargetFps(60, 12)).toBe(60)
    expect(adaptiveTargetFps(30, 12)).toBe(30)
    expect(adaptiveTargetFps(60, Number.NaN)).toBe(60)
    expect(adaptiveTargetFps(60, 0)).toBe(60)
  })
})
