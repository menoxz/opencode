import { applyEvent, emptyChatState, withHistory, type ChatState, type StreamEvent, type StreamMessage } from "../domain/stream"
import { bindStream } from "../transport/events"

/**
 * La connexion vivante — **une** pour toute l'application (ADR-016 décision 2).
 *
 * Un `EventSource` par écran serait ouvert et refermé à chaque changement de session, et deux écrans
 * montés en même temps en ouvriraient deux. Ce module possède donc la connexion, la garde tant qu'un
 * abonné existe, et la referme quand le dernier part. Il vit dans `shell/` parce qu'il appartient à
 * la coquille : aucun écran ne décide quand le serveur est écouté.
 *
 * L'état est tenu **par session** : passer d'un fil à l'autre ne rejoue pas l'historique, et revenir
 * sur un fil retrouve ce qui est arrivé entre-temps.
 */

type Listener = (state: ChatState) => void

const states = new Map<string, ChatState>()
const listeners = new Map<string, Set<Listener>>()
let stop: (() => void) | undefined
let connected = false

function notify(sessionId: string) {
  const state = states.get(sessionId)
  if (!state) return
  for (const listener of listeners.get(sessionId) ?? []) listener(state)
}

function each(changed: (state: ChatState) => ChatState | undefined) {
  for (const [sessionId, state] of states) {
    const next = changed(state)
    if (next && next !== state) {
      states.set(sessionId, next)
      notify(sessionId)
    }
  }
}

/**
 * Une **trame** d'événements, repliée en **une** écriture d'état (correctif de fluidité du 2026-11-08).
 *
 * Avant : un `applyEvent` par message SSE, donc une écriture et une notification par message — à
 * ~50 tokens par seconde, 50 projections du fil (`threadTurns` sur tous les messages) et 50 rendus
 * pour un contenu qu'on ne peut lire qu'une fois par frame. Maintenant le transport accumule ce qui
 * arrive entre deux frames et rend la main une seule fois : les événements sont repliés avant d'être
 * publiés, et un seul rendu en sort.
 */
function onEvents(events: readonly StreamEvent[]) {
  // `applyEvent` filtre déjà par session : un événement d'un autre fil ne réveille personne.
  each((state) => events.reduce(applyEvent, state))
}

function ensure() {
  if (stop) return
  stop = bindStream({
    onEvents,
    onConnection: (value) => {
      connected = value
      each((state) => (state.connected === value ? state : { ...state, connected: value }))
    },
  })
}

/** L'état courant d'un fil — créé à la demande, jamais `undefined`. */
export function chatState(sessionId: string): ChatState {
  const found = states.get(sessionId)
  if (found) return found
  const fresh = { ...emptyChatState(sessionId), connected }
  states.set(sessionId, fresh)
  return fresh
}

/** Abonne un écran. Rend la fonction de désabonnement ; le dernier parti ferme la connexion. */
export function subscribeChat(sessionId: string, listener: Listener): () => void {
  chatState(sessionId)
  ensure()

  const set = listeners.get(sessionId) ?? new Set<Listener>()
  set.add(listener)
  listeners.set(sessionId, set)
  listener(chatState(sessionId))

  return () => {
    set.delete(listener)
    if (set.size === 0) listeners.delete(sessionId)
    const remaining = [...listeners.values()].reduce((sum, entry) => sum + entry.size, 0)
    if (remaining === 0 && stop) {
      stop()
      stop = undefined
    }
  }
}

/**
 * Pose l'historique lu par REST **sous** le flux.
 *
 * L'ordre importe : entre l'ouverture de la page et la réponse, un tour a pu commencer. Écraser l'état
 * vivant perdrait ce tour ; `withHistory` fusionne et laisse le flux plus récent gagner.
 */
export function hydrateChat(sessionId: string, history: StreamMessage[]): void {
  const current = chatState(sessionId)
  const next = withHistory(current, history)
  states.set(sessionId, next)
  notify(sessionId)
}

/** Un état posé de l'extérieur (résolution optimiste d'un contrôle) — même chemin de notification. */
export function patchChat(sessionId: string, change: (state: ChatState) => ChatState): void {
  const current = chatState(sessionId)
  const next = change(current)
  if (next === current) return
  states.set(sessionId, next)
  notify(sessionId)
}

/** Hors test et hors démontage complet : ferme la connexion et oublie les états. */
export function releaseChat(): void {
  stop?.()
  stop = undefined
  states.clear()
  listeners.clear()
}
