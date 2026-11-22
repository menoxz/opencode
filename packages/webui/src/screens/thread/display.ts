import { createEffect, createMemo, createSignal, on, type Accessor } from "solid-js"
import type { AgentNode } from "../../domain/agents"
import { subagentRow, subagentRows, type SubagentRow } from "../../domain/subagents"
import { currentSession, pathTo, popSession, recallScroll, rememberScroll, type NavPath } from "./navigation"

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
  const rows = createMemo(() => subagentRows(options.nodes()))
  const shown = createMemo(() => currentSession(options.rootId(), path()))

  /** Le défilement de chaque session visitée, restauré au retour (jamais `0` écrit sur une inconnue). */
  const scrolls = new Map<string, number>()
  /** La position à rendre à la session affichée : consommée par le corps, après la mise en page. */
  const [restore, setRestore] = createSignal<{ key: string; top: number }>()

  /** La session racine a changé (rail, accueil) : la hiérarchie ouverte n'a plus de sens. */
  createEffect(
    on(options.rootId, () => {
      setPath([])
      scrolls.clear()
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
    restore,
    setRestore,
    openSession,
    backToParent,
    crumb,
    remember: (id: string, top: number) => rememberScroll(scrolls, id, top),
    recall: (id: string) => recallScroll(scrolls, id),
    /** Typé à part : un sous-agent de la liste, tel que la vue le rend. */
    rowOf: (id: string): SubagentRow | undefined => subagentRow(rows(), id),
  }
}
