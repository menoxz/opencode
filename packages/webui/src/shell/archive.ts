import { deleteSession } from "../transport/session"

/**
 * La purge des sessions d'un dossier archivé — **le seul geste irréversible de l'écran d'archive**.
 *
 * Elle vit dans `shell/` et non dans `screens/` parce qu'elle appelle le transport, et que la règle des
 * couches est explicite : un écran ne connaît ni `fetch`, ni une route. `DELETE /session/{id}` est la
 * seule façon de rendre l'espace disque et la liste de sessions d'un dossier qu'on ne veut plus.
 *
 * **Séquentiel, et pas en parallèle.** Un `Promise.all` sur trente-deux suppressions envoie
 * trente-deux écritures simultanées à un serveur qui tient une base SQLite : on gagne quelques
 * centaines de millisecondes et on risque des verrous. Le compte est rendu à chaque pas, pour que
 * l'interface puisse dire où elle en est — une suppression de trente-deux sessions ne doit pas
 * ressembler à un gel.
 *
 * **Un échec n'arrête pas la boucle** : si une session est déjà supprimée (404), les autres doivent
 * partir quand même. Le rapport dit combien ont réussi, combien ont échoué, et la première erreur.
 */
export type DestroyReport = {
  deleted: number
  failed: number
  /** La première erreur rencontrée, en clair — les suivantes n'apprendraient rien de plus. */
  error?: string
}

export async function destroySessions(
  ids: readonly string[],
  hooks: { onProgress?: (done: number, total: number) => void } = {},
): Promise<DestroyReport> {
  let deleted = 0
  let failed = 0
  let error: string | undefined

  for (const [index, id] of ids.entries()) {
    try {
      await deleteSession(id)
      deleted += 1
    } catch (cause) {
      failed += 1
      error ??= cause instanceof Error ? cause.message : String(cause)
    }
    hooks.onProgress?.(index + 1, ids.length)
  }

  return { deleted, failed, error }
}
