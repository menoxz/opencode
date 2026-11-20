import { abortSession, sendPrompt } from "../../transport/session"
import { messageParts } from "../../domain/attachments"
import type { StartPayload } from "../../ui/composer/Composer"

/**
 * Les **gestes d'envoi** du fil — écrire et arrêter. Extrait de `Thread.tsx` au lot L2, comme
 * `answers.ts` l'avait été pour les contrôles : la vue `Logs` fait franchir le plafond de 250 lignes
 * (`packages/webui/AGENTS.md`), et un envoi n'a rien à voir avec le choix d'une vue.
 *
 * Deux comportements y vivent, et ils sont la raison d'être du fichier :
 *  - **un échec d'envoi ne vide pas la saisie** : le compositeur ne l'efface qu'après un `true`, donc
 *    l'erreur remonte par `fail` et le texte reste là où l'utilisateur l'a écrit ;
 *  - **l'état « en cours » part du geste**, pas d'un sondage (`run`), sinon le bouton d'arrêt manque
 *    les tours courts.
 */
export function threadSender(options: {
  sessionId: string
  /** Dit l'échec à l'écran — jamais un `catch` muet. */
  fail: (message: string) => void
  scrollToEnd: () => void
  /** Enveloppe l'appel pour que l'écran sache qu'un tour est en cours dès le geste. */
  run: <T>(work: () => Promise<T>) => Promise<T>
}) {
  /** Le texte d'une erreur, quelle que soit sa forme côté transport. */
  const reason = (cause: unknown): string => (cause instanceof Error ? cause.message : String(cause))

  return {
    reason,

    /** `mode` : `queue` (le serveur parque l'invite) ou `steer` (dans le tour en cours, `metadata.steer`). */
    async send(payload: StartPayload, mode?: "queue" | "steer"): Promise<void> {
      const parts = messageParts(payload.text, payload.attachments, { steer: mode === "steer" })
      await options.run(() =>
        sendPrompt(options.sessionId, parts, { agent: payload.agent, model: payload.model, variant: payload.variant }),
      )
      options.scrollToEnd()
    },

    stop(): void {
      void abortSession(options.sessionId).catch((cause: unknown) => options.fail(`Could not stop — ${reason(cause)}`))
    },
  }
}
