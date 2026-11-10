import { copyText } from "../../ui/clipboard"
import { createSession, deleteSession, renameSession } from "../../transport/session"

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
   * Retire **la seule ligne** d'une session supprimée de l'état du rail.
   *
   * C'est ce qui remplace le `refetch()` qui suivait la suppression : recharger la liste rejouait la
   * projection entière, donc les dossiers et leurs comptes se réordonnaient sous le curseur alors
   * qu'une ligne venait de disparaître (demande du 2026-11-10). Le serveur a déjà confirmé la
   * suppression par son 200 ; relire la liste pour l'apprendre n'apprend rien de plus.
   */
  onSessionDeleted: (id: string) => void
  /**
   * Ajoute **la seule ligne** d'une session nouvellement créée dans l'état du rail.
   *
   * C'est ce qui remplace le `refetch()` retiré : sans lui, créer une session n'ajoutait rien à
   * l'affichage (relevé du 2026-11-09 : « aucune nouvelle session ajoutée »). Recharger toute la liste
   * réglait le symptôme en réordonnant les dossiers ; insérer localement donne la ligne sans relire ni
   * réordonner.
   */
  onSessionCreated: (session: { id: string; title: string; directory?: string; created: number }) => void
}

const reason = (cause: unknown): string => (cause instanceof Error ? cause.message : String(cause))

export function createRailActions(config: RailActionsConfig) {
  const start = (): void => {
    config.fail()
    /**
     * « New session » **n'ouvre rien** et ne crée rien (correctif du 2026-11-09).
     *
     * Avant : une session vide était créée puis son fil ouvert — l'utilisateur arrivait sur un écran
     * vide sans champ de saisie, alors que le départ se fait depuis l'accueil, où le compositeur choisit
     * l'agent, le modèle, le dossier et joint des fichiers. Créer la session ici la faisait naître
     * **avant** ces choix, sans pouvoir les exprimer.
     *
     * La session naît donc à l'envoi du premier message (`app.tsx`, `onStart`), et ce geste n'est qu'un
     * retour à l'écran de départ — qui est aussi le seul endroit où la portée de dossier se voit.
     */
    config.backHome()
  }

  /**
   * Démarrer une session **dans un dossier**, tout de suite.
   *
   * C'est le geste attendu derrière « Scope to `<dossier>` » (relevé du 2026-11-09 sur la page réelle,
   * au vrai clic : la portée était bien posée, la pilule du compositeur affichait le dossier, et
   * `/session?roots=true` restait à 68 avant comme après — **aucune session n'était créée**).
   *
   * Poser un scope ne suffisait pas : ce menu est rangé sous les **dossiers**, donc on l'ouvre depuis un
   * dossier pour y travailler, pas pour préparer une préférence. Créer la session ici et l'ouvrir donne
   * la page de session avec son compositeur, dans le bon dossier, sans étape intermédiaire.
   *
   * L'échec remonte par `fail` : une session qui ne se crée pas en silence laisserait l'utilisateur
   * devant un écran inchangé, ce qui est exactement le défaut corrigé.
   */
  const startIn = async (path: string): Promise<void> => {
    config.fail()
    try {
      const session = await createSession({ directory: path })
      config.onSessionCreated({ id: session.id, title: "New session", directory: path, created: Date.now() })
      config.refetchBusy()
      config.openSession(session.id)
    } catch (cause) {
      config.fail(`Could not start in this folder — ${reason(cause)}`)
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
   * Supprimer. Si la session était ouverte, on revient à l'accueil **avant** de retirer la ligne :
   * sinon la route pointe sur un identifiant qui n'existe plus et le fil affiche une erreur de lecture.
   *
   * La ligne part de l'état local (`onSessionDeleted`), la liste n'est **pas** relue : un `refetch()`
   * rejouait toute la projection et réordonnait les dossiers sous le curseur pour une seule ligne
   * disparue (demande du 2026-11-10).
   */
  const remove = async (id: string): Promise<void> => {
    config.fail()
    try {
      await deleteSession(id)
      if (config.currentSessionId() === id) config.backHome()
      config.onSessionDeleted(id)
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

  return { start, startIn, rename, remove, copy }
}
