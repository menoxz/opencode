/**
 * Pourquoi une session a été annulée.
 *
 * Mesure du 2026-11-17 : le parent avait lancé quatre sous-agents d'arrière-plan ; à l'annulation
 * du parent, `SessionRunState.cancelBackgroundJobs` les a tous annulés en cascade dans la même
 * seconde. Chacun a écrit un `MessageAbortedError` dont le message était le « Aborted » nu de la
 * requête LLM interrompue : impossible, dans le transcript de l'enfant comme dans le rapport rendu
 * au parent, de distinguer « arrêté par l'opérateur », « annulé par le parent » ou « échec ».
 *
 * Ce registre porte la cause jusqu'au processeur, qui la lit au moment de construire l'erreur.
 * Entrée à durée de vie courte (5 min) pour qu'une annulation ne puisse pas étiqueter un abort
 * ultérieur sans rapport ; la lecture consomme l'entrée.
 */

export type CancelCause = {
  readonly cause: string
  readonly at: number
}

const TTL_MS = 5 * 60_000

const causes = new Map<string, CancelCause>()

export function setCancelCause(sessionID: string, cause: string, now = Date.now()) {
  causes.set(sessionID, { cause, at: now })
}

export function peekCancelCause(sessionID: string, now = Date.now()): string | undefined {
  const entry = causes.get(sessionID)
  if (!entry) return undefined
  if (now - entry.at > TTL_MS) {
    causes.delete(sessionID)
    return undefined
  }
  return entry.cause
}

/** Lu une seule fois : l'annulation qui suit consomme la cause. */
export function takeCancelCause(sessionID: string, now = Date.now()): string | undefined {
  const cause = peekCancelCause(sessionID, now)
  causes.delete(sessionID)
  return cause
}

export function clearCancelCause(sessionID: string) {
  causes.delete(sessionID)
}

/**
 * Fenêtre pendant laquelle un rapport de sous-agent ne doit PAS réveiller son parent.
 *
 * Posée par un arrêt explicite (`SessionRunState.cancel` avec cascade) : les enfants annulés
 * déposent alors leur rapport, et sans cette fenêtre ces rapports armaient un run juste pendant
 * l'annulation — run interrompu dans la seconde, laissant un message assistant vide « Aborted ».
 * Mesuré le 2026-11-17 sur trois sessions.
 */
const wakeSuppressedUntil = new Map<string, number>()

const WAKE_SUPPRESSION_MS = 10_000

export function suppressWake(sessionID: string, ms = WAKE_SUPPRESSION_MS, now = Date.now()) {
  wakeSuppressedUntil.set(sessionID, now + ms)
}

export function isWakeSuppressed(sessionID: string, now = Date.now()): boolean {
  const until = wakeSuppressedUntil.get(sessionID)
  if (until === undefined) return false
  if (now > until) {
    wakeSuppressedUntil.delete(sessionID)
    return false
  }
  return true
}

/** Réservé aux tests. */
export function resetCancelCauses() {
  causes.clear()
}
