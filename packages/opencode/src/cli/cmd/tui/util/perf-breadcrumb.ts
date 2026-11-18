/**
 * Fil d'Ariane de performance : dernier événement/zone traversé par la TUI.
 *
 * Quand le thread principal se fige plusieurs secondes, le journal doit dire **ce qui était en
 * cours** au moment du gel. Chaque étape significative (réception d'un événement SSE, application
 * au store, rendu d'un gros bloc) dépose un marqueur ici ; le détecteur de stall
 * (`perf-governor.ts`) l'écrit avec la durée du blocage et la mémoire.
 */
let label = "boot"
let at = Date.now()
let size: number | undefined

export function markPerfBreadcrumb(next: string, payloadSize?: number) {
  label = next
  size = payloadSize
  at = Date.now()
}

export function perfBreadcrumb() {
  return { label, ageMs: Date.now() - at, size }
}
