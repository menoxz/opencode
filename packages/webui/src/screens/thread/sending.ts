import { createSignal, type Accessor } from "solid-js"
import { abortSession, sendPrompt } from "../../transport/session"
import { revertSession, unrevertSession } from "../../transport/revert"
import { withInterrupted, withRevert, type ChatState } from "../../domain/stream"
import type { ThreadTurn } from "../../domain/thread"
import { messageParts } from "../../domain/attachments"
import type { StartPayload } from "../../ui/composer/Composer"
import { orderedMessages } from "./runtime"
import { resumePoint, revertedTurns } from "./resume"

/**
 * Les **gestes du fil** — écrire, arrêter, reprendre. Extrait de `Thread.tsx` au lot L2, comme
 * `answers.ts` l'avait été pour les contrôles : la vue `Logs` fait franchir le plafond de 250 lignes
 * (`packages/webui/AGENTS.md`), et un envoi n'a rien à voir avec le choix d'une vue. Le lot L4b y
 * ajoute la reprise, pour la même raison : `Thread.tsx` était à trois lignes du plafond.
 *
 * Trois comportements y vivent, et ils sont la raison d'être du fichier :
 *  - **un échec d'envoi ne vide pas la saisie** : le compositeur ne l'efface qu'après un `true`, donc
 *    l'erreur remonte par `fail` et le texte reste là où l'utilisateur l'a écrit ;
 *  - **l'état « en cours » part du geste**, pas d'un sondage (`run`), sinon le bouton d'arrêt manque
 *    les tours courts ;
 *  - **rien n'est annoncé avant la réponse du serveur** : `interruptedAt` n'est posé qu'après un
 *    `abort` réussi, et le marqueur de reprise qu'après un `revert` réussi.
 */

/** Le texte d'une erreur, quelle que soit sa forme côté transport. */
function reason(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause)
}

export function threadSender(options: {
  /** La session **affichée** : elle change quand on ouvre un sous-agent, sans recréer l'écran. */
  sessionId: () => string
  /** Dit l'échec à l'écran — jamais un `catch` muet. */
  fail: (message: string) => void
  scrollToEnd: () => void
  /** Enveloppe l'appel pour que l'écran sache qu'un tour est en cours dès le geste. */
  run: <T>(work: () => Promise<T>) => Promise<T>
  /**
   * Appelé **après** un arrêt réussi, jamais avant : c'est le seul instant où l'on sait que la réponse
   * s'est arrêtée. Un arrêt en échec ne laisse aucune marque, sans quoi l'écran proposerait de reprendre
   * un tour qui continue.
   */
  stopped?: () => void
}) {
  return {
    reason,

    /** `mode` : `queue` (le serveur parque l'invite) ou `steer` (dans le tour en cours, `metadata.steer`). */
    async send(payload: StartPayload, mode?: "queue" | "steer"): Promise<void> {
      const parts = messageParts(payload.text, payload.attachments, { steer: mode === "steer" })
      await options.run(() =>
        sendPrompt(options.sessionId(), parts, { agent: payload.agent, model: payload.model, variant: payload.variant }),
      )
      options.scrollToEnd()
    },

    stop(): void {
      void abortSession(options.sessionId())
        .then(() => options.stopped?.())
        .catch((cause: unknown) => options.fail(`Could not stop — ${reason(cause)}`))
    },
  }
}

/** Ce que la frontière affiche : le message visé, et si un retour arrière est posé. */
export type ResumeView = { messageID: string; reverted: boolean }

/**
 * La **frontière de reprise** : ce qu'elle montre, et les trois gestes qu'elle offre.
 *
 * Elle ne décide de rien seule : `patch` écrit l'état partagé (`shell/live.patchChat`), `send` envoie le
 * prompt de reprise, `turns` sert à désigner le point. Ce qui lui appartient est la **séquence** — et
 * c'est là que se joue la correction du lot :
 *  - `revert` efface l'interruption (la frontière devient un retour arrière, pas un arrêt) ;
 *  - `unrevert` passe **avant** le prompt de reprise, sinon le prochain prompt purge les messages que
 *    l'utilisateur vient de restaurer (`docs/context/revert-api.md` F19–F27, F41–F42) ;
 *  - un échec n'invente rien : il rend le message du serveur, et aucun prompt n'est envoyé.
 *
 * La persistance n'est pas promise : `interruptedAt` est un signal local, `revert` ne survit pas à un
 * rechargement tant que le serveur ne le relit pas. L'écran ne le dit nulle part, et ne le suggère pas.
 */
export function threadResume(options: {
  /** La session affichée : les trois gestes visent celle que l'écran montre, jamais la racine. */
  sessionId: () => string
  state: Accessor<ChatState>
  turns: Accessor<readonly ThreadTurn[]>
  /**
   * Écrit l'état de la session : la coquille en est propriétaire, l'écran ne fait que le proposer.
   * Une **mise à jour fonctionnelle**, jamais un état lu d'avance : deux gestes enchaînés (effacer un
   * retour arrière, puis poser l'interruption) écraseraient sinon le premier par le second.
   */
  patch: (change: (state: ChatState) => ChatState) => void
  fail: (message: string) => void
  /** Envoie un prompt dans **cette** session — le geste de reprise passe par le même chemin que l'envoi. */
  send: (text: string) => Promise<void>
}) {
  const [busy, setBusy] = createSignal(false)

  /**
   * La frontière, s'il y en a une. Le retour arrière prime sur l'interruption : il en est la suite, et
   * deux frontières dans un même fil se contrediraient.
   */
  const boundary = (): ResumeView | undefined => {
    const revert = options.state().revert
    if (revert) return { messageID: revert.messageID, reverted: true }
    const point = resumePoint(options.turns(), options.state().interruptedAt)
    return point ? { messageID: point.messageID, reverted: false } : undefined
  }

  /** Les tours au point de reprise ou après — marqués, jamais retirés du fil. */
  const reverted = (): ReadonlySet<string> => revertedTurns(options.turns(), options.state().revert)

  /** Après un arrêt réussi : le dernier message assistant est celui qui a été coupé. */
  const interrupted = (): void => {
    const last = orderedMessages(options.state())
      .filter((entry) => entry.role === "assistant")
      .at(-1)
    if (!last) return
    options.patch((current) => withInterrupted(current, last.id))
  }

  /** Un nouveau prompt rend la parole : la frontière d'interruption n'a plus lieu d'être. */
  const settled = (): void => options.patch((current) => withInterrupted(current, undefined))

  /** Un seul appel à la fois : les trois gestes sont indisponibles pendant qu'il tourne. */
  const run = async (work: () => Promise<void>): Promise<void> => {
    if (busy()) return
    setBusy(true)
    try {
      await work()
    } catch (cause) {
      options.fail(reason(cause))
    } finally {
      setBusy(false)
    }
  }

  return {
    busy,
    boundary,
    reverted,
    interrupted,
    settled,

    /** Continuer : effacer d'abord un retour arrière, puis reprendre par un prompt dans la même session. */
    resume(): Promise<void> {
      return run(async () => {
        if (options.state().revert) {
          await unrevertSession(options.sessionId())
          options.patch((current) => withRevert(current, undefined))
        }
        await options.send("Continue")
      })
    },

    /** Revenir au point de la frontière : le serveur écrit le marqueur, aucune ligne ne disparaît ici. */
    undo(): Promise<void> {
      const point = boundary()
      if (!point || point.reverted) return Promise.resolve()
      return run(async () => {
        await revertSession(options.sessionId(), point.messageID)
        const marker = { messageID: point.messageID }
        options.patch((current) => withInterrupted(withRevert(current, marker), undefined))
      })
    },

    /** Restaurer : le marqueur est effacé côté serveur, les tours cessent d'être marqués. */
    restore(): Promise<void> {
      return run(async () => {
        await unrevertSession(options.sessionId())
        options.patch((current) => withRevert(current, undefined))
      })
    },
  }
}

export type ThreadResume = ReturnType<typeof threadResume>
