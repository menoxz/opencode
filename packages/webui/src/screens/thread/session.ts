import type { ChatState } from "../../domain/stream"
import { listStreamMessages } from "../../transport/session"
import { listPermissions, listQuestions } from "../../transport/interactions"
import { chatState, hydrateChat, patchChat, subscribeChat } from "../../shell/live"

/**
 * Le **suivi d'une session** : s'abonner au flux, charger l'historique, et récupérer les contrôles
 * déjà en attente. Extrait de `Thread.tsx` le 2026-11-07 — ce fichier dépassait le plafond de 250
 * lignes (272 mesurées par `structure.test.ts`), et un abonnement n'est pas un rendu.
 *
 * La fonction est **appelée à chaque changement d'identifiant**, sans démonter l'écran : c'est ce qui
 * évite le clignotement (le contenu précédent reste affiché pendant que le nouveau charge). Elle
 * renvoie son désabonnement, à passer à `onCleanup`.
 */

/** Fusionne les contrôles lus par REST dans ceux déjà arrivés par le flux, sans doublon. */
function merge<T extends { id: string }>(current: T[], incoming: T[]): T[] {
  const known = new Set(current.map((entry) => entry.id))
  const added = incoming.filter((entry) => !known.has(entry.id))
  return added.length === 0 ? current : [...current, ...added]
}

export type SessionTrack = {
  /** Reçoit chaque nouvel état de la session, poussé par le flux. */
  onState: (next: ChatState) => void
  /** Le lecteur était-il en bas avant la mise à jour ? Décide du défilement automatique. */
  follow: () => boolean
  /** Descend le fil en bas, s'il faut suivre. */
  scrollToEnd: () => void
  /** Le chargement initial est terminé — succès ou échec. */
  onReady: () => void
  /** Le chargement a échoué : le message est destiné à l'écran. */
  onFailure: (reason: string) => void
}

export function trackSession(id: string, track: SessionTrack): () => void {
  const stop = subscribeChat(id, (next) => {
    const follow = track.follow()
    track.onState(next)
    if (follow) track.scrollToEnd()
  })

  /**
   * L'historique n'est relu **que si le cache est froid**.
   *
   * Revenir au parent après avoir ouvert un sous-agent ne doit pas relire son fil : le store est déjà
   * indexé par session (`shell/live.ts`), et une relecture rejouerait l'hydratation sous les yeux du
   * lecteur. Une session vide reste chargée — c'est la seule où « rien » peut vouloir dire « pas encore
   * lu ». Le bouton Reload, lui, appelle `listStreamMessages` explicitement.
   */
  if (chatState(id).order.length === 0) {
    void listStreamMessages(id)
      .then((history) => hydrateChat(id, history))
      .catch((cause: unknown) =>
        track.onFailure(`Could not load this session — ${cause instanceof Error ? cause.message : String(cause)}`),
      )
      // Quoi qu'il arrive, le chargement est fini : sinon un échec laisserait « Loading… » à vie.
      .finally(() => track.onReady())
  } else {
    track.onReady()
  }

  /**
   * Les contrôles **déjà en attente** au chargement. Le flux ne rejoue pas le passé : sans ces deux
   * lectures, une page ouverte sur un agent bloqué n'afficherait rien. La vue des sous-agents les
   * demande aussi pour ses descendants (`F-06`), par la même fonction.
   */
  void loadSessionControls(id)

  return stop
}

/**
 * Charge les permissions et questions **déjà en attente** d'une session, et les fusionne dans son état.
 *
 * Même lecture que `trackSession`, exposée parce que la liste des sous-agents doit connaître l'état
 * `blocked` d'un enfant **avant** qu'il soit affiché : sans cela, un enfant déjà bloqué s'affichait
 * `idle` jusqu'à la première trame. Aucun endpoint nouveau : `listPermissions`/`listQuestions` sont
 * les routes existantes, filtrées sur `sessionID`.
 */
export function loadSessionControls(id: string): Promise<void> {
  return Promise.all([listPermissions(), listQuestions()])
    .then(([permissions, questions]) => {
      patchChat(id, (current) => ({
        ...current,
        permissions: merge(
          current.permissions,
          permissions.filter((entry) => entry.sessionID === id),
        ),
        questions: merge(
          current.questions,
          questions.filter((entry) => entry.sessionID === id),
        ),
      }))
    })
    .catch(() => undefined)
}
