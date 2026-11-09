import { createSession } from "../../transport/rail"
import { copyText } from "../../ui/clipboard"
import { deleteSession, renameSession } from "../../transport/session"

/**
 * Les **écritures** de la sidebar, rassemblées en un seul endroit.
 *
 * Extrait de `app.tsx` le 2026-11-03 : la composition atteignait 281 lignes contre un plafond de 250,
 * et la coupe qui a du sens sépare **lire** (la coque charge, route, projette) de **modifier**
 * (créer, renommer, supprimer, copier). Ces quatre actions ont la même forme — elles écrivent sur le
 * serveur, puis relisent — et la même exigence : un échec se voit, un succès se dit brièvement.
 *
 * Chaque action est une écriture réelle. Aucune ne part d'un effet de bord : un clic les déclenche.
 */

export type RailActionsConfig = {
  /** Relit la liste des sessions. */
  refetch: () => unknown
  /** Relit les sessions occupées. */
  refetchBusy: () => unknown
  /** Ouvre une session (écrit la route). */
  openSession: (id: string) => void
  /** Revient à l'accueil — utilisé quand la session ouverte vient d'être supprimée. */
  backHome: () => void
  /** La session actuellement ouverte, s'il y en a une. */
  currentSessionId: () => string | undefined
  /** Une erreur d'écriture s'affiche dans le rail. */
  fail: (message?: string) => void
  /** Un succès s'affiche une seconde, sans bloquer. */
  notify: (message?: string) => void
  /**
   * Le dossier où la **prochaine** session doit démarrer (`Scope to <dossier>`, feuille Folder, ou le
   * worktree du serveur par défaut). Absent = pas de portée, la session naît dans le worktree.
   *
   * Il est lu au moment du départ et non à la construction : la portée change sans que la coque soit
   * reconstruite, et une valeur figée ferait démarrer la session dans le dossier précédent.
   */
  scope: () => string | undefined
}

const reason = (cause: unknown): string => (cause instanceof Error ? cause.message : String(cause))

export function createRailActions(config: RailActionsConfig) {
  const start = async (): Promise<void> => {
    config.fail()
    try {
      // Le dossier est transmis **à la création** : c'est là que le serveur décide où la session vit.
      // Le lire ici (et non à la construction des actions) fait suivre un changement de portée.
      const session = await createSession({ title: "New session", directory: config.scope() })
      await config.refetch()
      config.refetchBusy()
      config.openSession(session.id)
    } catch (cause) {
      config.fail(`Could not create a session — ${reason(cause)}`)
    }
  }

  const rename = async (id: string, title: string): Promise<void> => {
    config.fail()
    try {
      await renameSession(id, title)
      await config.refetch()
    } catch (cause) {
      config.fail(`Could not rename — ${reason(cause)}`)
    }
  }

  /**
   * Supprimer. Si la session était ouverte, on revient à l'accueil **avant** de relire : sinon la
   * route pointe sur un identifiant qui n'existe plus et le fil affiche une erreur de lecture.
   */
  const remove = async (id: string): Promise<void> => {
    config.fail()
    try {
      await deleteSession(id)
      if (config.currentSessionId() === id) config.backHome()
      await config.refetch()
    } catch (cause) {
      config.fail(`Could not delete — ${reason(cause)}`)
    }
  }

  const copy = async (value: string, label: string): Promise<void> => {
    try {
      await copyText(value)
      config.notify(label)
    } catch (cause) {
      config.fail(`Could not copy — ${reason(cause)}`)
    }
  }

  return { start, rename, remove, copy }
}
