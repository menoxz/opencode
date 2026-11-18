import { appendFileSync } from "node:fs"
import { join } from "node:path"

type StatsRenderer = {
  targetFps: number
  maxFps: number
  getStats(): { fps: number; frameCount: number; averageFrameTime: number; minFrameTime?: number }
}

const ADAPTIVE = process.env["OPENCODE_TUI_ADAPTIVE_FPS"] !== "0"
const PERF_LOG = process.env["OPENCODE_TUI_PERF"]

/**
 * Gouverneur de fluidité : mesure les frames réelles et adapte la cadence.
 *
 * opentui expose `renderer.getStats()` (`fps`, `averageFrameTime`, `frameTimes`) dès que
 * `gatherStats: true`. Sur une session lourde, demander 60 fps alors qu'une frame coûte plus de
 * 16 ms produit un backlog et une impression de saccade ; on cible alors 30 fps soutenues, et on
 * remonte à 60 quand les frames redeviennent courtes (hystérésis 16/8 ms pour éviter l'oscillation).
 *
 * `OPENCODE_TUI_PERF=1` écrit une ligne toutes les 2 s dans `~/.local/share/opencodev2/tui-perf.log`
 * (fps, temps moyen de frame, cadence cible) — mesure objective au lieu d'une impression.
 */
/**
 * Cadence cible suivante, en fonction du temps moyen de frame observé. Hystérésis 16/8 ms pour
 * éviter l'oscillation 60 ↔ 30 sur une charge fluctuante.
 */
export function adaptiveTargetFps(current: number, averageFrameMs: number): number {
  if (!Number.isFinite(averageFrameMs) || averageFrameMs <= 0) return current
  if (averageFrameMs > 16) return 30
  if (averageFrameMs < 8) return 60
  return current
}

export function startPerfGovernor(renderer: StatsRenderer, intervalMs = 2_000) {
  const file = PERF_LOG
    ? join(process.env["USERPROFILE"] ?? process.cwd(), ".local", "share", "opencodev2", "tui-perf.log")
    : undefined

  const timer = setInterval(() => {
    let stats: ReturnType<StatsRenderer["getStats"]>
    try {
      stats = renderer.getStats()
    } catch {
      return
    }
    const average = stats.averageFrameTime
    if (ADAPTIVE) {
      const next = adaptiveTargetFps(renderer.targetFps, average)
      if (next !== renderer.targetFps) {
        renderer.targetFps = next
        renderer.maxFps = next
      }
    }
    if (!file) return
    try {
      appendFileSync(
        file,
        `${new Date().toISOString()} fps=${stats.fps.toFixed(1)} avgFrameMs=${average.toFixed(2)} targetFps=${renderer.targetFps}\n`,
      )
    } catch {
      // la mesure ne doit jamais perturber la TUI
    }
  }, intervalMs)

  timer.unref?.()
  return () => clearInterval(timer)
}
