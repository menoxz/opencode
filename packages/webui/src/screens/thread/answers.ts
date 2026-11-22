import { patchChat } from "../../shell/live"
import { rejectQuestion, replyPermission, replyQuestion } from "../../transport/interactions"

/**
 * Les réponses aux contrôles du fil — permission et question.
 *
 * Extraits de `Thread.tsx` (2026-11-08) parce qu'ils formaient un troisième rôle dans un fichier qui
 * tenait déjà l'accrochage, la lecture, l'envoi et l'arrêt : le fichier dépassait le plafond de 250
 * lignes. Ils ne dépendent pas du rendu — seulement de l'identifiant de session et d'un moyen de dire
 * l'échec —, donc ils se sortent sans affaiblir l'écran.
 *
 * **Résolution optimiste** : la carte est retirée tout de suite, le flux l'aurait retirée de toute
 * façon. Un bouton qui reste actif pendant l'aller-retour invite à cliquer deux fois.
 *
 * Un échec ne disparaît pas : il remonte par `fail`, que l'écran affiche. Un `catch` muet laisserait
 * l'utilisateur devant une carte qui ne répond plus.
 */
export function threadAnswers(sessionId: () => string, fail: (cause: unknown) => void) {
  const remove = (kind: "permissions" | "questions", id: string) =>
    patchChat(sessionId(), (current) => ({
      ...current,
      [kind]: current[kind].filter((entry) => entry.id !== id),
    }))

  return {
    resolve(id: string, reply: "once" | "always" | "reject") {
      remove("permissions", id)
      void replyPermission(id, reply).catch((cause: unknown) => fail(cause))
    },
    answer(id: string, answers: string[][]) {
      remove("questions", id)
      void replyQuestion(id, answers).catch((cause: unknown) => fail(cause))
    },
    dismiss(id: string) {
      remove("questions", id)
      void rejectQuestion(id).catch((cause: unknown) => fail(cause))
    },
  }
}
