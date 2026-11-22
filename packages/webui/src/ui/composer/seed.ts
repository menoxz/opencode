import { createEffect, on, type Accessor } from "solid-js"
import type { SessionSeed } from "./state"

/**
 * Applique la graine d'une session **une seule fois** : au changement de session, ou à son premier
 * chargement. Jamais à une trame.
 *
 * `Thread` reconstruit `sessionSeed` à chaque projection (busy, token) ; l'ancienne dépendance objet
 * rappelait `applySession` → `reset()` à chaque trame, effaçant brouillon, pièces jointes, agent et
 * modèle (défaut QA `F-19`). Le verrou est une **session**, pas une valeur : une trame de la même
 * session ne peut pas le rouvrir. Extraite de `Composer.tsx` pour tenir le plafond de 250 lignes.
 */
export function bindSessionSeed(input: {
  /** `undefined` au premier montage : la graine s'applique alors au premier chargement. */
  sessionId: Accessor<string | undefined>
  seed: Accessor<SessionSeed | undefined>
  apply: (seed?: SessionSeed) => void
}): void {
  let seededSession: string | undefined
  let seedApplied = false

  createEffect(
    on(
      input.sessionId,
      (id) => {
        seededSession = id
        seedApplied = false
        /**
         * Au changement de session, on applique **toujours** : une graine si elle existe, sinon
         * `undefined`. Conditionner l'appel à `hasSeed` laissait le brouillon, les pièces jointes et
         * l'agent de la session précédente dans une session sans message utilisateur (`F-23`).
         */
        input.apply(hasSeed(input.seed()) ? input.seed() : undefined)
        seedApplied = true
      },
      { defer: true },
    ),
  )

  createEffect(() => {
    // `undefined` = premier chargement : la graine doit s'appliquer une fois au montage.
    if (seedApplied) return
    if (seededSession !== undefined && seededSession !== input.sessionId()) return
    if (!hasSeed(input.seed())) return
    input.apply(input.seed())
    seedApplied = true
  })
}

/** Une graine vide ne mérite ni reset ni application : elle ne porte aucune information. */
export function hasSeed(seed?: SessionSeed): boolean {
  return Boolean(seed && (seed.agent !== undefined || seed.model !== undefined || seed.variant !== undefined))
}
