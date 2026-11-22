import { chatState, hydrateChat } from "../../shell/live"
import { listStreamMessages } from "../../transport/session"

/**
 * L'historique d'un sous-agent, **dans le store partagé** — jamais dans un cache parallèle.
 *
 * `D-0027` : la carte a besoin des jetons et des sources d'un enfant, mais elle ne doit pas devenir un
 * second lecteur. Elle hydrate donc `shell/live.ts` (`chatState`/`hydrateChat`), exactement comme le
 * `Thread` ; la ligne et le nœud lisent ensuite le même état. L'accès REST vit ici, dans un module de
 * l'écran, pas dans `parts/` (`packages/webui/AGENTS.md` : jamais de route depuis une partie).
 *
 * Une session déjà hydratée n'est pas relue ; un appel en vol n'est pas doublé.
 */
const inFlight = new Set<string>()

export function ensureSubagentHistory(id: string): void {
  if (chatState(id).order.length > 0 || inFlight.has(id)) return
  inFlight.add(id)
  void listStreamMessages(id)
    .then((history) => hydrateChat(id, history))
    .catch(() => undefined)
    .finally(() => inFlight.delete(id))
}
