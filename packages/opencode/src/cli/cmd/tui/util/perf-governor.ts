import { appendFileSync } from "node:fs"
import { join } from "node:path"
import { perfBreadcrumb } from "./perf-breadcrumb"

type StatsRenderer = {
  targetFps: number
  maxFps: number
  requestRender?(): void
  getStats(): { fps: number; frameCount: number; averageFrameTime: number; minFrameTime?: number }
}

const ADAPTIVE = process.env["OPENCODE_TUI_ADAPTIVE_FPS"] !== "0"
const PERF_LOG = process.env["OPENCODE_TUI_PERF"]

/**
 * Cadence cible suivante, en fonction du temps moyen de frame observé. Hystérésis 16/8 ms pour
 * éviter l'oscillation 60 ↔ 30 sur une charge fluctuante.
 */
export function adaptiveTargetFps(current: number, averageFrameMs: number): number {
  if (!Number.isFinite(averageFrameMs) || averageFrameMs <= 0) return current
  // Seuils larges : un pic transitoire ne doit pas épingler la cadence à 30. Mesuré le
  // 2026-11-18 : après un gel, avg=10,8 ms maintenait target=30 (retour à 60 exigé sous 8 ms).
  if (averageFrameMs > 20) return 30
  if (averageFrameMs < 12) return 60
  return current
}

/**
 * Gouverneur de fluidité + détecteur de gel.
 *
 * Mesures du 2026-11-18 sur la TUI réelle : frames à 7-13 ms (donc dans le budget de 16 ms) mais
 * fps moyen 14 et des **gels de plusieurs secondes** décrits par l'utilisateur — animations
 * comprises. Un gel de plusieurs secondes n'est pas un problème de rendu : c'est du travail
 * synchrone qui bloque le thread principal (parse markdown d'un gros bloc, traitement d'un
 * événement, GC). D'où deux sondes :
 *
 * - toutes les 2 s : `fps`, temps moyen de frame, cadence cible, RSS/heap, dernier marqueur ;
 * - toutes les 100 ms : dérive du timer ; au-delà de 400 ms on journalise `STALL` avec la durée,
 *   le dernier marqueur traversé (type d'événement SSE, taille de charge utile) et la mémoire.
 *
 * `OPENCODE_TUI_PERF=1` active l'écriture dans `~/.local/share/opencodev2/tui-perf.log`.
 */
export function startPerfGovernor(renderer: StatsRenderer, intervalMs = 2_000) {
  const file = PERF_LOG
    ? join(process.env["USERPROFILE"] ?? process.cwd(), ".local", "share", "opencodev2", "tui-perf.log")
    : undefined

  const write = (line: string) => {
    if (!file) return
    try {
      appendFileSync(file, line + "\n")
    } catch {
      // la mesure ne doit jamais perturber la TUI
    }
  }

  const STALL_MS = 400
  let expected = Date.now() + 100
  const stallTimer = setInterval(() => {
    const now = Date.now()
    const drift = now - expected
    expected = now + 100
    if (drift < STALL_MS) return
    const crumb = perfBreadcrumb()
    const memory = process.memoryUsage()
    write(
      `${new Date(now).toISOString()} STALL stallMs=${drift} last=${crumb.label} ageMs=${crumb.ageMs}` +
        `${crumb.size === undefined ? "" : ` size=${crumb.size}`} rssMB=${Math.round(memory.rss / 1048576)} heapMB=${Math.round(memory.heapUsed / 1048576)}`,
    )
  }, 100)
  stallTimer.unref?.()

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
    const memory = process.memoryUsage()
    write(
      `${new Date().toISOString()} fps=${stats.fps.toFixed(1)} avgFrameMs=${average.toFixed(2)} targetFps=${renderer.targetFps}` +
        ` rssMB=${Math.round(memory.rss / 1048576)} heapMB=${Math.round(memory.heapUsed / 1048576)} last=${perfBreadcrumb().label}`,
    )
  }, intervalMs)
  timer.unref?.()

  return () => {
    clearInterval(stallTimer)
    clearInterval(timer)
  }
}
