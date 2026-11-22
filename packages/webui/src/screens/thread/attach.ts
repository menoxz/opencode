import { createEffect, on, onCleanup, type Accessor } from "solid-js"
import type { ChatState } from "../../domain/stream"
import { chatState } from "../../shell/live"
import { trackSession } from "./session"

/**
 * L'**accrochage** de la session affichée : poser son état, charger si le cache est froid, s'abonner,
 * restaurer son défilement, et se désabonner proprement.
 *
 * Extrait de `Thread.tsx` (`D-0027`) : c'est de la plomberie de session, pas du rendu, et le composant
 * dépassait le plafond de 250 lignes. Le comportement est celui du 2026-11-11, inchangé : un état vide
 * poussé par `subscribeChat` n'écrase pas un contenu affiché, et le défilement du parent est rendu
 * après la mise en page (`restore`, consommé par `TurnWindow`).
 */
export function trackShownSession(options: {
  shown: Accessor<string>
  body: () => HTMLElement | undefined
  state: Accessor<ChatState>
  setState: (state: ChatState) => void
  setReady: (ready: boolean) => void
  setFailure: (reason?: string) => void
  remember: (id: string, top: number) => void
  recall: (id: string) => number | undefined
  setRestore: (value: { key: string; top: number } | undefined) => void
  nearBottom: () => boolean
  scrollToEnd: () => void
}) {
  createEffect(
    on(options.shown, (id, previous) => {
      // L'état est **toujours** celui de la session affichée : le poser seulement si le cache était
      // chaud faisait hériter une session froide de l'état de la précédente (correctif du 2026-11-11).
      const cached = chatState(id)
      options.setState(cached)
      options.setReady(cached.order.length > 0)
      options.setFailure()

      if (previous && options.body()) options.remember(previous, options.body()!.scrollTop)

      /**
       * La restitution est **une donnée passée au corps**, pas une écriture ici : le corps seul sait
       * quand la mise en page est faite, et son collage au bas écraserait un `scrollTop` posé trop tôt
       * (`321 → 0` mesuré). Une session jamais visitée n'a pas de position : on n'en invente pas.
       */
      const saved = options.recall(id)
      options.setRestore(saved === undefined ? undefined : { key: id, top: saved })

      onCleanup(
        trackSession(id, {
          // `subscribeChat` notifie immédiatement : un état vide écraserait le contenu affiché
          // (`turns: 8 → 0`, mesuré). On l'ignore jusqu'à l'hydratation.
          onState: (next) =>
            next.order.length === 0 && options.state().order.length > 0 ? undefined : options.setState(next),
          follow: options.nearBottom,
          scrollToEnd: options.scrollToEnd,
          onReady: () => options.setReady(true),
          onFailure: (reason) => options.setFailure(reason),
        }),
      )
    }),
  )
}
