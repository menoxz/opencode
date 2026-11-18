import { createEffect, createSignal, onCleanup } from "solid-js"

/**
 * Horloge d'animation unique pour la TUI.
 *
 * Avant : chaque élément animé ouvrait son propre `setInterval` — navbar 120 ms, spinners 80 ms,
 * bg-pulse 16 ms, compteurs de raisonnement 250 ms. Sur une session lourde, ces timers indépendants
 * produisaient des redraws désynchronisés et non coalescés : l'animation paraissait saccadée alors
 * que le rendu, lui, était correct.
 *
 * Ici : un seul timer de 16 ms alimente un signal partagé, et il ne tourne **que** si au moins un
 * consommateur est actif (`active()`). Tous les glyphes lisent la même horloge, donc une frame de
 * rendu suffit à les faire avancer ensemble.
 */
const FRAME_MS = 16

const [tick, setTick] = createSignal(0)
let users = 0
let timer: ReturnType<typeof setInterval> | undefined
let target: { requestRender(): void } | undefined

/**
 * Branche le renderer sur l'horloge : chaque tick demande explicitement une frame.
 *
 * Mesure du 2026-11-18 sur la TUI réelle (session busy) : frames à 7-13 ms, donc dans le budget de
 * 16 ms, mais **0 % d'échantillons ≥ 50 fps** et 14 fps en moyenne. Les mises à jour de signal
 * n'entraînaient pas de peinture : le renderer attendait ses propres événements. Une frame par tick
 * (coût mesuré ~10 ms) donne des animations à 60 fps sans saturer.
 */
export function attachAnimationRenderer(renderer: { requestRender(): void }) {
  target = renderer
}

function retain() {
  users += 1
  if (timer) return
  timer = setInterval(() => {
    setTick((value) => value + 1)
    target?.requestRender()
  }, FRAME_MS)
}

function release() {
  users = Math.max(0, users - 1)
  if (users > 0 || !timer) return
  clearInterval(timer)
  timer = undefined
}

/**
 * Renvoie la valeur courante de l'horloge commune. `active` pilote le timer : passé à `false`, plus
 * aucun réveil n'a lieu (aucune animation visible). À appeler dans un composant (utilise `onCleanup`).
 */
export function useAnimationFrame(active: () => boolean = () => true): () => number {
  createEffect(() => {
    if (!active()) return
    retain()
    onCleanup(release)
  })
  return tick
}

/** Index de glyphe pour un spinner : une frame par `ticksPerFrame` (5 × 16 ms = 80 ms). */
export function spinnerGlyphIndex(value: number, size: number, ticksPerFrame = 5): number {
  return Math.floor(value / ticksPerFrame) % size
}
