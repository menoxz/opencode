import { createSignal, onCleanup, onMount } from "solid-js"
import { chatState, subscribeChat } from "../../shell/live"
import { rowState, rowStateLabel } from "../../domain/subagents"

/**
 * L'état d'**une** session de sous-agent, abonné par la ligne qui l'affiche.
 *
 * Deux vues le consomment (liste et carte) : le statut vient du même endroit, donc une ligne et son
 * nœud ne peuvent pas se contredire. L'abonnement est par session, pas par vue : une trame d'un enfant
 * ne réveille que sa ligne, jamais la liste entière.
 */
export function useSubagentState(id: string) {
  const [state, setState] = createSignal(chatState(id))

  onMount(() => {
    const stop = subscribeChat(id, setState)
    onCleanup(stop)
  })

  /** Une permission ou une question en attente arrête le travail sur l'humain, pas sur le temps. */
  const blocked = () => state().permissions.length > 0 || state().questions.length > 0
  const status = () => rowState(state().status, blocked())

  return { state, blocked, status, label: () => rowStateLabel(status()) }
}
