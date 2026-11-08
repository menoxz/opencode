import { createEffect, createMemo, createResource, createSignal, on, onCleanup } from "solid-js"
import { agentCount, agentTree, type AgentNode } from "../../domain/agents"
import { subscribeChat } from "../../shell/live"
import { listChildSessions } from "../../transport/session"

/**
 * L'état de la vue des sous-agents : la hiérarchie, l'ouverture du panneau et sa largeur.
 *
 * Extraits de `Thread.tsx` parce qu'ils sont **partagés par deux endroits** : le bouton vit dans
 * l'en-tête (barre de navigation) et le panneau vit sur le bord droit. Un état local dans le panneau
 * aurait obligé l'en-tête à deviner le compte, ou le panneau à dessiner son propre bouton — ce qui est
 * exactement le placement que l'utilisateur a rejeté le 2026-11-08.
 *
 * Le rechargement est **borné et conditionnel** : une sous-session naît pendant le tour, donc la liste
 * bouge ; mais on ne sonde que panneau ouvert. Il n'existe pas d'événement serveur documenté pour
 * « un enfant est né », et sonder au repos serait du gaspillage pur.
 */

/** Bornes de largeur du panneau : en dessous, le titre d'un agent ne tient plus ; au-dessus, il mange le fil. */
export const AGENTS_MIN = 260
export const AGENTS_MAX = 640
export const AGENTS_DEFAULT = 360

export function createAgentsState(rootId: () => string) {
  const [open, setOpen] = createSignal(false)
  const [width, setWidth] = createSignal(AGENTS_DEFAULT)
  /** Statut vivant par identifiant de sous-session, tenu ici : un abonnement par agent, pas un par ligne. */
  const [statuses, setStatuses] = createSignal<Record<string, string>>({})

  const [sessions, { refetch }] = createResource(async () => listChildSessions())

  const nodes = createMemo(() => agentTree(rootId(), sessions() ?? []))
  const count = createMemo(() => agentCount(nodes()))
  const busy = createMemo(() => Object.values(statuses()).some((status) => status === "busy"))

  // Rafraîchissement seulement quand le panneau est ouvert, et jamais empilé : l'intervalle est détruit
  // à la fermeture comme au démontage.
  createEffect(
    on(open, (isOpen) => {
      if (!isOpen) return
      void refetch()
      const timer = setInterval(() => void refetch(), 4000)
      onCleanup(() => clearInterval(timer))
    }),
  )

  /**
   * Un abonnement par agent présent, refait quand la liste change, défait proprement.
   *
   * `subscribeChat` crée l'état à la demande : suivre un enfant ne demande aucune connexion
   * supplémentaire, la coquille applique déjà chaque trame à toutes les sessions suivies.
   */
  createEffect(() => {
    const ids = flatIds(nodes())
    const stops = ids.map((id) =>
      subscribeChat(id, (state) =>
        setStatuses((previous) =>
          previous[id] === state.status ? previous : { ...previous, [id]: state.status },
        ),
      ),
    )
    onCleanup(() => {
      for (const stop of stops) stop()
    })
  })

  /** Redimensionnement par le bord gauche du panneau, borné. */
  const startResize = (event: PointerEvent) => {
    event.preventDefault()
    const startX = event.clientX
    const startWidth = width()
    const move = (moveEvent: PointerEvent) => {
      const next = startWidth - (moveEvent.clientX - startX)
      setWidth(Math.max(AGENTS_MIN, Math.min(AGENTS_MAX, Math.round(next))))
    }
    const up = () => {
      window.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", up)
    }
    window.addEventListener("pointermove", move)
    window.addEventListener("pointerup", up)
  }

  return { open, setOpen, toggle: () => setOpen((value) => !value), width, startResize, nodes, count, busy, statuses }
}

function flatIds(nodes: readonly AgentNode[]): string[] {
  return nodes.flatMap((node) => [node.id, ...flatIds(node.children)])
}
