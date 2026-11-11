import { createEffect, on, onCleanup, type Accessor } from "solid-js"
import { createSessionRunning } from "./running"

/**
 * L'activité d'un fil : le geste d'envoi **et** le statut du flux, remontés au parent.
 *
 * `createSessionRunning` ne signale que les tours lancés depuis cet écran (et son sondage
 * `/session/status`, qui répond vide sur ce build). Une session lancée ailleurs — TUI, autre onglet —
 * laissait donc le rail muet : aucune ligne n'animait son spinner (constaté le 2026-11-11). Le statut
 * du flux SSE, lui, arrive pour tout tour qui travaille : il est donc reporté aussi.
 *
 * Extrait de `Thread.tsx` le même jour : ce fichier tenait le plafond de 250 lignes d'ADR-014.
 */
export function createThreadActivity(
  sessionId: Accessor<string>,
  status: Accessor<string>,
  notify?: (active: boolean) => void,
): { activity: ReturnType<typeof createSessionRunning>; busy: Accessor<boolean> } {
  const activity = createSessionRunning(sessionId, notify)
  const busy = () => status() !== "idle" || activity.running()

  createEffect(
    on(busy, (active) => {
      notify?.(active)
    }),
  )

  /**
   * Quitter un fil qui travaille **rend la main** : sans cette sortie, le parent gardait « en cours »
   * pour toujours et sa ligne de rail restait marquée comme active alors que plus personne ne suivait
   * ce fil (défaut relevé à la revue du 2026-11-11). `onCleanup` s'exécute au démontage de l'écran.
   */
  onCleanup(() => {
    notify?.(false)
  })

  return { activity, busy }
}
