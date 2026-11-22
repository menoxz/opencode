import { createEffect, createMemo, createResource, createSignal, on, onCleanup } from "solid-js"
import { agentCount, agentTree } from "../../domain/agents"
import { listChildSessions } from "../../transport/session"
import { loadSessionControls } from "./session"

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
/** 560 px : la carte C tient sa hiérarchie et sa prose courte sans devenir un tableau (`proposals.md` §5). */
export const AGENTS_DEFAULT = 560

export function createAgentsState(rootId: () => string, busy: () => boolean = () => false) {
  const [open, setOpen] = createSignal(false)
  const [width, setWidth] = createSignal(AGENTS_DEFAULT)

  /**
   * La liste est **scopée à la session** : `listChildSessions(rootId)` descend `/children`, donc une
   * session neuve voit ses enfants même si la liste globale est bornée ou d'un autre dossier. La
   * ressource se recharge quand la racine change.
   */
  const [sessions, { refetch }] = createResource(rootId, (id) => listChildSessions(id))

  const nodes = createMemo(() => agentTree(rootId(), sessions() ?? []))
  const count = createMemo(() => agentCount(nodes()))

  /**
   * Rafraîchissement **borné** : au repos et feuille fermée, aucun minuteur. Pendant un tour (`busy`),
   * la liste est relue toutes les 4 s même feuille fermée — sans ça, une session montée avec 0 enfant
   * gardait `count = 0`, le bouton restait masqué et `open` ne pouvait jamais devenir vrai (cycle mort
   * constaté en QA). Le passage à `busy` déclenche une lecture immédiate, puis l'intervalle prend le
   * relais pour les enfants qui naissent plus tard dans le tour. Le minuteur est détruit au repos comme
   * au démontage.
   */
  createEffect(
    on(
      () => [open(), busy()] as const,
      ([isOpen, isBusy]) => {
        if (!isOpen && !isBusy) return
        void refetch()
        const timer = setInterval(() => {
          if (open() || busy()) void refetch()
        }, 4000)
        onCleanup(() => clearInterval(timer))
      },
    ),
  )

  /**
   * Un enfant peut être **déjà bloqué** avant l'ouverture du panneau : `trackSession` ne charge les
   * contrôles que de la session affichée. On les demande pour chaque descendant, une fois par
   * identifiant — c'est ce qui fait apparaître `blocked` sans attendre une trame.
   */
  const loaded = new Set<string>()
  createEffect(() => {
    if (!open()) return
    for (const id of flatIds(nodes())) {
      if (loaded.has(id)) continue
      loaded.add(id)
      void loadSessionControls(id)
    }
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

  return { open, setOpen, toggle: () => setOpen((value) => !value), width, startResize, nodes, count }
}

function flatIds(nodes: ReturnType<typeof agentTree>): string[] {
  return nodes.flatMap((node) => [node.id, ...flatIds(node.children)])
}
