import { createSignal } from "solid-js"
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

/**
 * Les sessions qui travaillent **dans toute l'application**.
 *
 * Le rail lisait `/session/status` (qui répond vide sur ce build) et le geste d'envoi de l'écran
 * courant : une session lancée ailleurs — TUI, autre onglet — n'allumait donc aucun spinner sur sa
 * ligne (constaté le 2026-11-11). Le statut du flux SSE, lui, arrive pour tout tour qui travaille ; il
 * suffit de le publier ici, une fois par trame, pour que le rail en dispose sans sondage.
 */
const [busyIds, setBusyIds] = createSignal<ReadonlySet<string>>(new Set<string>())/** Dernier événement reçu, par session : c'est ce qui distingue un tour vivant d'un tour abandonné. */
const lastEventAt = new Map<string, number>()

function sameSet(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  if (a === b) return true
  if (a.size !== b.size) return false
  for (const id of a) if (!b.has(id)) return false
  return true
}

/**
 * Une session travaille-t-elle ? La question porte sur le **tour assistant**, pas sur l'outil.
 *
 * Premiere version : le statut du flux, ou une etape `running`/`pending`. Elle s'eteignait donc entre
 * deux outils — quand le modele redige — alors que le tour n'etait pas fini (releve du 2026-11-11 :
 * « le spinner ne tourne que pendant qu'un outil s'execute »). Le bon critere est la **fin du tour** :
 * un message assistant qui n'a pas de `completed` travaille encore.
 *
 * Les deux cas ou l'absence de `completed` ne veut pas dire « en cours » sont ecartes :
 * un message **en echec** (le tour est mort, il ne travaillera plus : c'est ce qui laissait une ligne
 * « en cours » treize minutes apres un echec) et un message **vide** (rien n'a encore ete produit, donc
 * rien n'atteste un travail). Le statut du flux reste un signal d'appoint quand il est present.
 */
/**
 * Un tour assistant sans date de fin **et** qui a émis quelque chose récemment travaille.
 *
 * Deux garde-fous, chacun pour un défaut constaté le 2026-11-11 :
 *  - le **statut** n'est pas consulté (`/session/status` répond `{}` sur ce build, et un tour en échec
 *    laisse un `busy` collé sans événement `idle`) ;
 *  - la **vivacité** est bornée par le dernier événement reçu pour la session : un tour abandonné par le
 *    serveur garde un message sans `completed` pour toujours — « Échec authentification » restait « en
 *    cours » treize minutes après l'échec. Une étape de plusieurs minutes (commande longue) reste sous
 *    la borne, qui est large.
 */
const LIVE_WINDOW_MS = 5 * 60 * 1000

function working(sessionId: string, state: ChatState): boolean {
  const seen = lastEventAt.get(sessionId)
  if (seen === undefined || Date.now() - seen > LIVE_WINDOW_MS) return false
  return Object.values(state.messages).some(
    (message) =>
      message.role === "assistant" &&
      message.completed === undefined &&
      message.error === undefined &&
      message.parts.length > 0,
  )
}
function refreshBusy() {
  const next = new Set<string>()
  for (const [sessionId, state] of states) if (working(sessionId, state)) next.add(sessionId)
  // Même identité quand rien ne change : sinon chaque trame réveillerait toute la projection du rail.
  setBusyIds((previous) => (sameSet(previous, next) ? previous : next))
}

/** L'ensemble des sessions en cours, suivi par la connexion vivante. */
export function liveBusy(): ReadonlySet<string> {
  return busyIds()
}

function notify(sessionId: string) {
  const state = states.get(sessionId)
  if (!state) return
  refreshBusy()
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
  // Un événement peut désigner une session **jamais ouverte** (tour lancé depuis la TUI ou un autre
  // onglet) : sans état pour l'accueillir, `each` l'ignorerait et le rail resterait muet. On crée donc
  // l'état à la volée — il ne porte que ce que le flux dit, ce qui suffit pour connaître son statut.
  for (const event of events) {
    const sessionId = (event as { sessionID?: string }).sessionID
    if (sessionId) {
      lastEventAt.set(sessionId, Date.now())
      if (!states.has(sessionId)) chatState(sessionId)
    }
  }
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
  setBusyIds(new Set<string>())
}
