import { createSignal, onCleanup, onMount } from "solid-js"
import { fetchBusySessionIds } from "../../transport/session"

/**
 * `createSessionRunning` — l'état « en cours » d'**une** session, lu auprès du serveur.
 *
 * Pourquoi ce module existe (constat du 2026-11-11 : « le compositeur n'affiche pas le bouton d'arrêt
 * alors que la session est en cours ») : le statut venu du flux ne suffisait pas à décider si un tour
 * tourne, et la déduction tirée des parties restait collée après un tour interrompu — un échec laissait
 * une étape `running` dans l'historique, donc un bouton d'arrêt sur une session au repos.
 * `/session/status` est la seule source qui dit vrai dans les deux sens.
 *
 * Deux règles de coût : on interroge **toutes les deux secondes** (une exécution se voit donc en moins
 * de deux secondes), et **jamais onglet caché** — un état qui doit se voir n'a rien à rafraîchir quand
 * personne ne regarde.
 */
export function createSessionRunning(sessionId: () => string, onChange?: (active: boolean) => void, interval = 2000) {
  const [polled, setPolled] = createSignal(false)
  /**
   * L'état « un envoi est en cours », tenu **par le geste** et non par un sondage.
   *
   * Sans lui, le bouton d'arrêt dépendait d'une interrogation toutes les deux secondes : sur une
   * exécution courte, le sondage tombait après la fin et le bouton n'apparaissait jamais — c'est ce qui
   * a été constaté le 2026-11-11 (« le composant de saisie n'affiche pas le bouton d'arrêt alors que la
   * session est en cours »). Dès que l'envoi part, l'utilisateur doit pouvoir arrêter.
   */
  const [sending, setSending] = createSignal(false)

  onMount(() => {
    const check = () => {
      if (document.hidden) return
      const id = sessionId()
      // Une vue sans session (enfant refermé) n'a rien à demander : pas d'appel pour un identifiant vide.
      if (!id) return
      void fetchBusySessionIds()
        .then((ids) => setPolled(ids.has(id)))
        // Un statut illisible ne doit pas faire croire à une exécution : mieux vaut pas de bouton
        // d'arrêt qu'un bouton qui ne peut rien arrêter.
        .catch(() => setPolled(false))
    }
    check()
    const timer = window.setInterval(check, interval)
    onCleanup(() => window.clearInterval(timer))
  })

  return {
    /** Vrai pendant un envoi, ou tant que le serveur liste la session comme occupée. */
    running: () => polled() || sending(),
    /**
     * Enveloppe un envoi : l'état « en cours » existe exactement le temps de la requête, donc il
     * s'éteint quand le tour rend la main, sans minuteur ni seuil arbitraire.
     */
    run: async <T>(fn: () => Promise<T>): Promise<T> => {
      setSending(true)
      onChange?.(true)
      try {
        return await fn()
      } finally {
        setSending(false)
        onChange?.(false)
      }
    },
  }
}
