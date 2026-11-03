/**
 * Le modèle de la sidebar — **pur**, sans réactivité (ADR-014 : `model.ts` décide du contenu).
 *
 * Décisions de conception qu'il porte, et qui ne doivent pas fuir dans le rendu :
 *  - un projet est **replié sauf l'actif** (décision 3-A) : c'est une règle, donc une fonction ;
 *  - replié, il montre l'**âge** de sa session la plus récente, jamais un nombre (référence DSH) ;
 *  - au-delà de trois sessions, on résume par « Show N more sessions » — la liste ne doit pas
 *    repousser les autres projets hors de l'écran ;
 *  - le filtre est insensible à la casse **et aux accents** : chercher « depuis » doit trouver
 *    « Dépenses ».
 */

export type SessionEntry = {
  id: string
  title: string
  /** Horodatage de dernière activité, en ms. */
  updatedAt: number
  /** Une action tourne : la ligne montre un spinner (décision 1 validée). */
  busy?: boolean
}

export type ProjectGroup = {
  id: string
  name: string
  /**
   * Le dossier du projet, quand il est connaissable. Facultatif parce que l'écran ne l'invente pas :
   * une action qui copierait `""` serait un bouton mort, et `ProjectBlock` ne l'affiche que si la
   * valeur existe. Renseigné par `domain/rail.ts` (`projectPath`).
   */
  path?: string
  sessions: SessionEntry[]
}

/** Nombre de sessions montrées avant le résumé. */
export const VISIBLE_SESSIONS = 3

/** Minuscules sans diacritiques : « Dépenses » → « depenses ». */
export function fold(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
}

/** Filtre les projets et leurs sessions. Un projet dont aucune session ne correspond reste visible si son nom correspond. */
export function filterProjects(groups: ProjectGroup[], query: string): ProjectGroup[] {
  const needle = fold(query.trim())
  if (!needle) return groups
  const out: ProjectGroup[] = []
  for (const group of groups) {
    const nameHit = fold(group.name).includes(needle)
    const sessions = group.sessions.filter((session) => fold(session.title).includes(needle))
    if (nameHit || sessions.length > 0) out.push({ ...group, name: group.name, sessions: nameHit ? group.sessions : sessions })
  }
  return out
}

/**
 * Vrai si le projet est replié.
 *
 * Ordre de priorité, et il a changé le 2026-11-03 : **le geste de l'utilisateur passe avant la
 * règle de l'actif**. Un projet ouvert par défaut parce qu'une de ses sessions est affichée ne
 * pouvait plus être replié d'un clic — mesuré : `aria-expanded` restait `false` puis `true` sans
 * jamais se refermer depuis le fil. Désormais :
 *  1. `closedIds` : un projet **explicitement** replié le reste ;
 *  2. `openIds` : un projet explicitement ouvert le reste ;
 *  3. sinon, ouvert seulement s'il est le projet actif (décision 3-A).
 */
export function isCollapsed(
  group: ProjectGroup,
  activeProjectId: string | undefined,
  openIds: readonly string[],
  closedIds: readonly string[] = [],
): boolean {
  if (closedIds.includes(group.id)) return true
  if (openIds.includes(group.id)) return false
  return group.id !== activeProjectId
}

export type Slice = {
  shown: SessionEntry[]
  hiddenCount: number
}

/**
 * Découpe les sessions d'un projet ouvert : trois visibles, le reste résumé.
 *
 * **L'active est toujours montrée**, même au-delà des trois. Sans cette règle, replier une liste
 * faisait disparaître la session qu'on est en train de lire : le rail ne disait plus où l'on est, et
 * il fallait déplier pour le retrouver. Elle est ajoutée à sa place naturelle (à la fin de la tranche
 * visible), pas en tête : l'ordre reste celui de l'activité.
 */
export function sliceSessions(group: ProjectGroup, expanded: boolean, activeId?: string): Slice {
  if (expanded || group.sessions.length <= VISIBLE_SESSIONS) {
    return { shown: group.sessions, hiddenCount: 0 }
  }

  const shown = group.sessions.slice(0, VISIBLE_SESSIONS)
  if (activeId && !shown.some((session) => session.id === activeId)) {
    const active = group.sessions.find((session) => session.id === activeId)
    if (active) shown.push(active)
  }
  return { shown, hiddenCount: group.sessions.length - shown.length }
}

/** Temps relatif court : `now`, `3m`, `2h`, `1d`, `2w`. */
export function formatAgo(now: number, at: number): string {
  const minutes = Math.max(0, Math.round((now - at) / 60000))
  if (minutes < 1) return "now"
  if (minutes < 60) return `${minutes}m`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours}h`
  const days = Math.round(hours / 24)
  if (days < 7) return `${days}d`
  return `${Math.round(days / 7)}w`
}

/**
 * Ce qu'un projet replié montre à droite : l'âge de sa session la plus récente.
 *
 * C'est la référence qui tranche ce point : elle affiche `21d`, pas le nombre de sessions. Replié, ce
 * qu'on cherche est « est-ce que ce projet a bougé », pas « combien de conversations il contient » —
 * le nombre ne se compare pas d'un projet à l'autre, l'âge si.
 */
export function collapsedMeta(group: ProjectGroup, collapsed: boolean, now: number): string | undefined {
  if (!collapsed || group.sessions.length === 0) return undefined
  const latest = group.sessions.reduce(
    (max, session) => (session.updatedAt > max ? session.updatedAt : max),
    group.sessions[0].updatedAt,
  )
  return formatAgo(now, latest)
}

/**
 * Le libellé de la commande qui règle le nombre de sessions montrées.
 *
 * **Les deux sens**, parce qu'un résumé à sens unique est un cul-de-sac : mesuré le 2026-11-03, une
 * fois les 25 sessions dépliées, le bouton « Show 22 more sessions » disparaissait et il n'existait
 * plus aucun moyen de revenir à trois lignes sans recharger la page.
 */
export function moreLabel(hiddenCount: number, expanded: boolean): string | undefined {
  if (expanded) return "Show less"
  if (hiddenCount <= 0) return undefined
  return `Show ${hiddenCount} more session${hiddenCount === 1 ? "" : "s"}`
}

/**
 * L'initiale d'un compte, pour la pastille du pied de rail.
 *
 * `local` donne `L`, `Amevi Jean-Luc` donne `A`. Une chaîne vide donne `?` plutôt qu'une pastille
 * vide : un trou dans une ligne se lit comme un défaut de rendu, pas comme une absence de compte.
 */
export function initial(account: string): string {
  const first = account.trim().charAt(0)
  return first ? first.toUpperCase() : "?"
}
