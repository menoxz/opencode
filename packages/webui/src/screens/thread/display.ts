import { createEffect, createMemo, createSignal, on, type Accessor } from "solid-js"
import type { AgentNode } from "../../domain/agents"
import { keepRows, subagentRow, subagentRows, type SubagentRow } from "../../domain/subagents"
import { currentSession, pathTo, popSession, type NavPath } from "./navigation"

/**
 * La **session affichée** sous la session racine : la pile des sous-agents ouverts, le chemin réel
 * d'une cible, le fil d'Ariane, et la mémoire de défilement par session.
 *
 * Extrait de `Thread.tsx` (`D-0027`) pour deux raisons : le composant tenait le plafond de 250 lignes,
 * et cette logique n'a rien à voir avec le rendu du fil — elle décide seulement **quelle** session le
 * fil montre, et où le lecteur en était. Elle se vérifie donc sans DOM (`navigation.ts`, tests purs).
 */
export function createSubagentNav(options: {
  rootId: Accessor<string>
  nodes: Accessor<readonly AgentNode[]>
  rootTitle: Accessor<string | undefined>
}) {
  const [path, setPath] = createSignal<NavPath>([])
  /** L'ancien objet est rendu quand la ligne n'a pas changé : `<For>` de Solid compare par référence. */
  let previousRows: SubagentRow[] = []
  /** La dernière position de lecture par session, capturée **avant** tout masquage (`F-27`). */
  const scrolls = new Map<string, number>()
  const rememberScroll = (id: string, top: number | undefined) => {
    if (typeof top === "number" && Number.isFinite(top)) scrolls.set(id, top)
  }
  const restoreScroll = (id: string) => scrolls.get(id)
  const rows = createMemo(() =>
    (previousRows = keepRows(previousRows, subagentRows(options.nodes(), options.rootId()))),
  )
  const shown = createMemo(() => currentSession(options.rootId(), path()))

  /** La session racine a changé (rail, accueil) : la hiérarchie ouverte n'a plus de sens. */
  createEffect(
    on(options.rootId, () => {
      setPath([])
      previousRows = []
    }),
  )

  /** Un sous-agent s'ouvre en **un clic**, et la pile va jusqu'à son parent réel. */
  const openSession = (id: string) => setPath(pathTo(options.rootId(), rows(), id))
  const backToParent = () => setPath(popSession(path()))

  const crumb = createMemo(() => {
    const child = subagentRow(rows(), shown())
    if (!child) return undefined
    const parent = child.parentId ? subagentRow(rows(), child.parentId) : undefined
    return {
      parent: parent ? `${parent.agent} — ${parent.title || "untitled task"}` : (options.rootTitle() ?? "Session"),
      child: `${child.agent} — ${child.title || "untitled task"}`,
    }
  })

  return {
    rows,
    shown,
    openSession,
    backToParent,
    crumb,
    rememberScroll,
    restoreScroll,
    /** Typé à part : un sous-agent de la liste, tel que la vue le rend. */
    rowOf: (id: string): SubagentRow | undefined => subagentRow(rows(), id),
  }
}
