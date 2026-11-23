import { createEffect, createMemo, createSignal, on, onCleanup } from "solid-js"
import type { ChatState, ChatStatus, StreamMessage } from "../../domain/stream"
import type { ThreadTurn } from "../../domain/thread"
import { reuseTurns, threadTurns, turnInProgress, turnStartedAt, turnsEqual } from "../../domain/thread"

/**
 * Le **côté vivant** du fil : ce qui n'est ni une projection ni un rendu — le temps qui passe et le
 * défilement. Extrait de `Thread.tsx` le 2026-11-08 pour tenir le plafond de 250 lignes, mais surtout
 * parce que ces trois choses se testent et se règlent séparément du composant.
 */

/**
 * La projection du fil, avec **partage de structure** (2026-11-08).
 *
 * `<For>` compare les éléments par identité : une projection neuve rend chaque tour « nouveau » et le
 * fil entier est détruit puis recréé (mesuré : 755 retraits et 755 ajouts en 16 s, pour 15 changements
 * de texte). `reuseTurns` garde l'objet de tout tour inchangé, donc seul le tour en cours est recréé.
 *
 * Extraite ici après avoir poussé `Thread.tsx` au-delà du plafond de 250 lignes : c'est de la
 * plomberie de projection, pas du rendu.
 */
export function createTurns(state: () => ChatState): () => ThreadTurn[] {
  let previous: ThreadTurn[] = []
  return createMemo(() => {
    const messages = orderedMessages(state())
    return (previous = reuseTurns(previous, threadTurns(messages)))
  }, undefined, { equals: turnsEqual })
}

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
  const now = createLiveClock(working)
  return () => {
    const state = active().state()
    return { status: state.status, working: working(), retry: state.retry, since: since(), now: now() }
  }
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
  queueMicrotask(() => {
    // Un corps masqué perd sa position et ignore une écriture : le coller au bas pendant qu'on lit un
    // enfant écraserait la position du parent. `ThreadBody` la restaure, mais seulement si on ne l'a
    // pas d'abord poussée à `scrollHeight`.
    if (!body || body.style.display === "none") return
    body.scrollTo({ top: body.scrollHeight })
  })
}

/**
 * Les prompts **utilisateur** du fil, dans l'ordre, pour le rappel `↑` du compositeur.
 *
 * Dérivé de la projection (`ThreadTurn`) plutôt que du flux : le fil affiche déjà le texte que
 * l'utilisateur a écrit, et le rappel doit rendre **ce qu'il a vu**, pas les parties synthétiques que le
 * serveur ajoute au message. Un tour sans texte (invite qui ne portait qu'une pièce jointe) est écarté :
 * il remplirait le champ d'une ligne blanche.
 */
export function promptTexts(turns: readonly ThreadTurn[]): string[] {
  const out: string[] = []
  for (const turn of turns) {
    if (turn.role !== "user") continue
    const text = turn.text.trim()
    if (text.length > 0) out.push(text)
  }
  return out
}

/**
 * `true` si le focus est dans un champ de saisie.
 *
 * C'est la garde qui rend une touche globale utilisable : `Home`/`End` doivent déplacer le curseur
 * dans le champ de prompt, pas faire défiler le fil. Sans elle, écrire dans le compositeur deviendrait
 * impossible dès que la touche est écoutée au niveau de la fenêtre.
 */
export function isTypingTarget(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null
  if (!element) return false
  const tag = element.tagName?.toLowerCase()
  if (tag === "input" || tag === "textarea" || tag === "select") return true
  return element.isContentEditable === true
}

/** Début ou fin du fil, d'un seul geste (demande du 2026-11-08). */
export function jumpThread(body: HTMLElement | null | undefined, where: "start" | "end"): void {
  if (!body) return
  body.scrollTo({ top: where === "start" ? 0 : body.scrollHeight })
}

/**
 * `Home` / `End` amènent au début ou à la fin de la session (demande du 2026-11-08).
 *
 * Une session de 735 tours ne se parcourt pas à la molette : `End` rejoint la réponse en cours, `Home`
 * remonte à l'origine du fil. Les modificateurs sont laissés au navigateur (`Ctrl+Home` dans un champ,
 * `Cmd+Home` sur macOS) et la frappe dans un champ est ignorée — voir `isTypingTarget`.
 *
 * Rend la fonction de détachement : un écouteur sur `window` qui n'est pas retiré survit au démontage
 * de l'écran, et deux écrans montés feraient défiler deux fois.
 */
export function bindThreadKeys(body: () => HTMLElement | null | undefined): () => void {
  const onKey = (event: KeyboardEvent) => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return
    if (isTypingTarget(event.target)) return
    if (event.key === "Home") {
      event.preventDefault()
      jumpThread(body(), "start")
    } else if (event.key === "End") {
      event.preventDefault()
      jumpThread(body(), "end")
    }
  }
  window.addEventListener("keydown", onKey)
  return () => window.removeEventListener("keydown", onKey)
}

/** Le dernier agent/modèle/variante **réellement employés** par la session (dernier prompt utilisateur). */
export function lastSessionSeed(state: ChatState) {
  const last = orderedMessages(state).filter((entry) => entry.role === "user").at(-1)
  return last ? { agent: last.agent, model: last.model, variant: last.model?.variant } : undefined
}