import { createEffect, createMemo, createSignal, on, onCleanup } from "solid-js"
import type { ChatState, ChatStatus, StreamMessage } from "../../domain/stream"
import { turnInProgress, turnStartedAt } from "../../domain/thread"

/**
 * La **ligne d'état vivante** du fil, extraite de `runtime.ts` le 2026-11-25 pour tenir le plafond de
 * 250 lignes une fois l'attente du fournisseur nommée (D-00xx) : ici l'état, l'horloge et la position
 * dans l'ordre du serveur — rien qui touche au défilement ni à la projection.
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
 * `true` si le dernier message assistant porteur de contenu a déjà exécuté un outil.
 *
 * Sert à dater l'attente du fournisseur : elle ne commence qu'une fois une étape engagée, sinon
 * « Waiting… » s'afficherait dès l'envoi du prompt, sur un tour qui n'a encore rien demandé.
 */
export function lastAssistantHasStep(messages: readonly StreamMessage[]): boolean {
  for (let index = messages.length - 1; index >= 0; index--) {
    const message = messages[index]
    if (message.role !== "assistant" || message.parts.length === 0) continue
    return message.parts.some((part) => part.kind === "step")
  }
  return false
}

/**
 * L'horloge de la ligne d'état (D-0032), gardée par `active` et non par `anyRunning`.
 *
 * Le ticker d'étapes ne bat que sur une part `step` en cours ; la ligne s'affiche sur `busy()` de
 * session, donc un envoi parti avant le premier pas aurait un compteur figé. Même forme que
 * `createThreadClock` : l'intervalle n'existe que pendant le travail et meurt au retour au repos.
 */
export function createLiveClock(active: () => boolean): () => number {
  const [now, setNow] = createSignal(Date.now())
  createEffect(
    on(active, (busy) => {
      if (!busy) return
      /**
       * Relire l'heure **à chaque reprise** (D-0033) : `busy` peut battre plus vite que la seconde
       * (statut de flux + sondage, `activity.ts:20`), et le minuteur mourrait avant d'avoir tiré —
       * compteur gelé puis sauté (QA : figé sur `1m 08s` ~11 s, puis `1m 26s`).
       */
      setNow(Date.now())
      const timer = setInterval(() => setNow(Date.now()), 1000)
      onCleanup(() => clearInterval(timer))
    }),
  )
  return now
}

/** Ce que `ThreadLive` affiche : l'état, et de quoi dater le travail en cours (D-0032). */
export type LiveLine = {
  status: ChatStatus
  working: boolean
  /**
   * `true` quand le harnais travaille mais qu'**aucune étape n'est en cours** : fenêtre où le
   * fournisseur prépare le prochain token (mesuré : jusqu'à 160 s à cache chaud sur un prompt de
   * 460 k tokens). Sans ce mot, l'écran ne se distingue pas d'un blocage.
   */
  waiting?: boolean
  /** Le départ de l'attente courante — la durée se compte depuis elle, pas depuis le tour. */
  waitingSince?: number
  retry?: string
  /** Le départ retenu, ou `undefined` tant qu'aucune source ne le donne. */
  since?: number
  now: number
}

/**
 * Alimente la ligne d'état (D-0032, D-0035, D-0036) : l'horloge, l'ancre du tour et l'état de session,
 * en un seul accesseur pour que `Thread` reste sous le plafond de 250 lignes.
 *
 * `since` vient du **fil** — `turnStartedAt` — et plus du front `busy`. C'est le correctif de trois
 * défauts mesurés : la durée repartait de la date d'un tour antérieur (`40m 53s`), reculait quand
 * `busy` battait (`42m 09s → 2s`), et la ligne restait affichée après la fin du tour (`1m 03s`) ou
 * restait vide pendant un outil (`F-QA-23`). Rien n'est mémorisé : un `busy` qui bat ne peut donc ni
 * poser ni effacer l'ancre, `since` se déduit à chaque lecture.
 *
 * `working` a **trois** sources, dans cet ordre de besoin (D-0036) : le tour a une réponse non finie ;
 * le statut serveur n'est pas `idle` — c'est la fenêtre entre deux itérations, où la réponse précédente
 * est finie mais le tour continue (`F-V35-3`) ; le geste est parti et le fil ne porte encore aucune
 * date — fenêtre d'envoi optimiste, sans laquelle la ligne se tairait au moment précis où l'utilisateur
 * vient d'envoyer.
 */
export function createLiveFeed(
  active: () => { busy: () => boolean; state: () => ChatState },
): () => LiveLine {
  const messages = () => orderedMessages(active().state())
  const status = () => active().state().status
  /**
   * Un tour n'a une horloge que tant qu'il **vit** : une réponse non finie, ou un statut serveur qui
   * n'est pas `idle` (fenêtre entre deux itérations). Un tour fini n'a plus de durée en cours, et sa
   * date — désormais stable sur le **premier** assistant du tour (D-0036) — servirait sinon d'ancre au
   * geste suivant, en affichant l'âge du tour précédent (`40m 53s` au départ d'un run neuf, `F-QA-29`).
   */
  const live = createMemo(() => turnInProgress(messages()) || status() !== "idle")
  const since = createMemo(() => (live() ? turnStartedAt(messages()) : undefined))
  /** Le geste a démarré et le fil ne porte encore aucune date : fenêtre d'envoi, pas un état de tour. */
  const sending = createMemo(() => active().busy() && since() === undefined)
  const working = createMemo(() => turnInProgress(messages()) || status() !== "idle" || sending())
  /**
   * Le harnais travaille mais plus rien ne tourne : la main est au fournisseur. Le cas se produit
   * après chaque outil (l'étape « outil » est finie, le prochain appel n'a pas encore rendu son
   * premier token) et entre deux itérations. C'est exactement le gel que l'utilisateur voit.
   *
   * Gardé par « une étape a déjà eu lieu » : au tout début d'un tour (message utilisateur seul,
   * envoi optimiste) la ligne garde son libellé de travail, et l'état n'est pas une attente qui
   * laisserait croire qu'un tour est déjà engagé.
   */
  const waiting = createMemo(() => working() && lastAssistantHasStep(messages()) && !anyRunning(messages()))
  const [waitingSince, setWaitingSince] = createSignal<number>()
  createEffect(on(waiting, (value) => setWaitingSince(value ? Date.now() : undefined)))
  const now = createLiveClock(working)
  return () => {
    const state = active().state()
    return {
      status: state.status,
      working: working(),
      waiting: waiting(),
      waitingSince: waitingSince(),
      retry: state.retry,
      since: since(),
      now: now(),
    }
  }
}
