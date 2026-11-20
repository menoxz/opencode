/**
 * Les **vues du fil** — ce que le panneau principal montre, et rien de plus (ADR-017 §H L2).
 *
 * Une vue est un **état d'écran**, jamais une route : passer à `Logs` ne change pas l'adresse, ne
 * recharge pas la session et ne remonte pas le fil. C'est ce qui permet de revenir à la conversation
 * avec son défilement intact — une route aurait tout démonté et rejoué la lecture REST.
 *
 * Deux états, et deux seulement. `nextView` ne peut pas produire un troisième état : une valeur venue
 * du DOM (attribut, futur paramètre d'URL) est ignorée plutôt que propagée, sinon un état inconnu
 * ferait disparaître le fil sans que rien ne l'affiche.
 */

export type ThreadView = "conversation" | "logs"

/** L'ordre d'affichage : la conversation d'abord, parce que c'est l'état par défaut. */
export const THREAD_VIEWS: readonly ThreadView[] = ["conversation", "logs"]

export function isThreadView(value: unknown): value is ThreadView {
  return value === "conversation" || value === "logs"
}

/** La vue à poser pour une demande : une demande invalide laisse la vue courante en place. */
export function nextView(current: ThreadView, requested: unknown): ThreadView {
  return isThreadView(requested) ? requested : current
}

export type ViewCopy = {
  /** Le nom accessible du groupe de deux boutons. */
  group: string
  conversation: string
  logs: string
}

/**
 * Les libellés, **visibles** : un pictogramme seul obligerait à deviner ce qu'il ouvre, et l'en-tête
 * porte déjà un bouton sans texte (`back`). Ici le choix se lit.
 */
export function viewCopy(): ViewCopy {
  return {
    group: "View",
    conversation: "Conversation",
    logs: "Logs",
  }
}
