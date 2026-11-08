import { createEffect, createMemo, createSignal, on, onCleanup } from "solid-js"
import type { ChatState, StreamMessage } from "../../domain/stream"

/**
 * Le **côté vivant** du fil : ce qui n'est ni une projection ni un rendu — le temps qui passe et le
 * défilement. Extrait de `Thread.tsx` le 2026-11-08 pour tenir le plafond de 250 lignes, mais surtout
 * parce que ces trois choses se testent et se règlent séparément du composant.
 */

/** Les messages dans l'ordre du serveur (`order`), sans trou si un message manque. */
export function orderedMessages(state: ChatState): StreamMessage[] {
  return state.order.flatMap((id) => (state.messages[id] ? [state.messages[id]] : []))
}

/**
 * `true` si **une** étape est encore en cours (ou en attente) quelque part dans le fil.
 *
 * C'est la condition qui fait battre l'horloge et rien d'autre : au repos, aucun minuteur ne tourne.
 * `pending` compte comme en cours — une étape annoncée mais pas commencée va durer, et la faire
 * disparaître du décompte ferait clignoter l'horloge entre deux appels.
 */
export function anyRunning(messages: readonly StreamMessage[]): boolean {
  return messages.some((message) =>
    message.parts.some(
      (part) => part.kind === "step" && (part.state === "running" || part.state === "pending"),
    ),
  )
}

/**
 * L'horloge des durées (demande du 2026-11-08).
 *
 * `threadTurns` reçoit `now` au lieu de lire l'heure : la projection reste pure et testable, mais une
 * durée n'avançait donc **qu'aux changements d'état** — un outil long qui n'émet rien affichait un
 * temps figé. On fait battre une seconde, et seulement tant qu'une étape tourne.
 *
 * `running` est un mémo de **booléen** : sa valeur ne change qu'aux transitions, donc l'effet ne
 * recrée pas l'intervalle à chaque événement. Un `createEffect` posé directement sur `state()` le
 * ferait, et le minuteur ne battrait jamais — c'est le piège qui rend ce genre d'horloge silencieuse.
 */
export function createThreadClock(state: () => ChatState): () => number {
  const [now, setNow] = createSignal(Date.now())
  const running = createMemo(() => anyRunning(orderedMessages(state())))
  createEffect(
    on(running, (busy) => {
      if (!busy) return
      const timer = setInterval(() => setNow(Date.now()), 1000)
      onCleanup(() => clearInterval(timer))
    }),
  )
  return now
}

/**
 * `true` quand la vue est **au bas** du fil, à la marge près.
 *
 * La marge (160 px) est ce qui évite les deux comportements extrêmes : sans elle, un défilement d'un
 * pixel coupait le suivi ; avec une marge trop large, le fil refusait de suivre alors qu'on lisait le
 * bas. Une valeur mesurée sur une hauteur de ligne de 21 px : environ sept lignes et demie.
 */
export function nearBottomAt(body: HTMLElement | null | undefined, margin = 160): boolean {
  if (!body) return true
  return body.scrollHeight - body.scrollTop - body.clientHeight < margin
}

/**
 * Descend au bas **après** la frame courante.
 *
 * `queueMicrotask` et pas un appel direct : au moment où on l'appelle, le contenu ajouté n'est pas
 * encore mesuré, donc `scrollHeight` est périmé et on s'arrête avant le bas.
 */
export function scrollBodyToEnd(body: HTMLElement | null | undefined): void {
  queueMicrotask(() => body?.scrollTo({ top: body.scrollHeight }))
}
