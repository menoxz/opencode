import { Show } from "solid-js"
import { useTheme } from "../context/theme"
import { useKV } from "../context/kv"
import type { JSX } from "@opentui/solid"
import type { RGBA } from "@opentui/core"
import { spinnerGlyphIndex, useAnimationFrame } from "../util/animation-clock"

export const SPINNER_FRAMES = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"]

export function Spinner(props: { children?: JSX.Element; color?: RGBA }) {
  const { theme } = useTheme()
  const kv = useKV()
  const color = () => props.color ?? theme.textMuted
  // Horloge d'animation commune (un seul timer 16 ms pour toute la TUI) : le glyphe avance toutes
  // les 5 frames, soit 80 ms — même cadence qu'avant, sans un timer par spinner.
  const tick = useAnimationFrame()
  const glyph = () => SPINNER_FRAMES[spinnerGlyphIndex(tick(), SPINNER_FRAMES.length)] ?? SPINNER_FRAMES[0]
  return (
    <Show when={kv.get("animations_enabled", true)} fallback={<text fg={color()}>⋯ {props.children}</text>}>
      <box flexDirection="row" gap={1}>
        <text fg={color()}>{glyph()}</text>
        <Show when={props.children}>
          <text fg={color()}>{props.children}</text>
        </Show>
      </box>
    </Show>
  )
}
