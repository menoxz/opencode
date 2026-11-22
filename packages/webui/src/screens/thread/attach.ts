import { createEffect, on, onCleanup, type Accessor } from "solid-js"
import { emptyChatState, type ChatState } from "../../domain/stream"
import { chatState } from "../../shell/live"
import { trackSession } from "./session"

/**
 * L'**accrochage** d'une session affichée : poser son état, charger si le cache est froid, s'abonner,
 * et se désabonner proprement.
 *
 * `D-0027` monte **deux** vues (racine et enfant) : la racine reste accrochée et son corps reste monté
 * quand on lit un enfant, donc son état et son défilement ne sont jamais rejoués. Un identifiant absent
 * (vue enfant fermée) remet la vue à vide sans toucher au store.
 */
export function trackShownSession(options: {
  shown: Accessor<string | undefined>
  body: () => HTMLElement | undefined
  state: Accessor<ChatState>
  setState: (state: ChatState) => void
  setReady: (ready: boolean) => void
  setFailure: (reason?: string) => void
  nearBottom: () => boolean
  scrollToEnd: () => void
}) {
  createEffect(
    on(options.shown, (id) => {
      if (!id) {
        options.setState(emptyChatState(""))
        options.setReady(false)
        options.setFailure()
        return
      }

      // L'état est **toujours** celui de la session affichée : le poser seulement si le cache était
      // chaud faisait hériter une session froide de l'état de la précédente (correctif du 2026-11-11).
      const cached = chatState(id)
      options.setState(cached)
      options.setReady(cached.order.length > 0)
      options.setFailure()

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
