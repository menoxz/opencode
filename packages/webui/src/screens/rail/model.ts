/**
 * Le modèle de la sidebar — **pur**, sans réactivité (ADR-014 : `model.ts` décide du contenu).
 *
 * Décisions de conception qu'il porte, et qui ne doivent pas fuir dans le rendu :
 *  - un projet est **replié sauf l'actif** (décision 3-A) : c'est une règle, donc une fonction ;
 *  - replié, il montre l'**âge** de sa session la plus récente, jamais un nombre (référence DSH) ;
 *  - au-delà de dix sessions, on résume par « read more (N) » — la liste ne doit pas repousser les
 *    autres projets hors de l'écran, et le dépliage révèle le dossier entier, toutes époques ;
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

/**
 * Nombre de sessions montrées par dossier déplié avant le contrôle « read more ».
 *
 * Dix : assez pour reconnaître un dossier à ses titres récents, assez peu pour que quatre dossiers
 * tiennent dans une colonne. Le reste est **derrière le contrôle**, jamais perdu ni tronqué.
 */
export const VISIBLE_SESSIONS = 10

/**
 * La fenêtre temporelle du rail — choisie sur la ligne d'un dossier, appliquée à **toutes** les
 * sessions affichées (demande du 2026-11-08).
 *
 * Pourquoi un choix explicite et non une règle automatique : la base contient des sessions de plusieurs
 * mois, et couper à une date fixe cacherait du travail récent sur un dossier ancien. L'utilisateur sait
 * ce qu'il cherche ; le rail ne fait que lui donner la fenêtre.
 */
export type SessionRange = "all" | "week" | "fortnight" | "month"

/** Les options du menu, dans l'ordre du plus large au plus étroit. */
export const SESSION_RANGES: readonly { value: SessionRange; label: string }[] = [
  { value: "all", label: "All time" },
  { value: "week", label: "Past week" },
  { value: "fortnight", label: "Past two weeks" },
  { value: "month", label: "Past month" },
]

const DAY_MS = 24 * 60 * 60 * 1000

/** Le début de la fenêtre, en ms. `all` rend 0 : tout est plus récent que l'époque. */
export function rangeStart(range: SessionRange, now: number): number {
  switch (range) {
    case "week":
      return now - 7 * DAY_MS
    case "fortnight":
      return now - 14 * DAY_MS
    case "month":
      return now - 30 * DAY_MS
    default:
      return 0
  }
}

/**
 * Retire les dossiers qui n'ont **aucune** session dans la fenêtre — sans toucher à leurs sessions.
 *
 * La fenêtre choisit quels **dossiers** sont actifs aujourd'hui ; elle ne tronque pas leur histoire.
 * C'est la différence avec la version précédente, qui filtrait les sessions elles-mêmes : un dossier
 * ancien n'avait alors plus rien à révéler, et « read more » n'aurait montré que la fenêtre, jamais le
 * dossier entier.
 *
 * `all` rend les groupes tels quels — pas de copie inutile, et l'identité est préservée pour les
 * comparaisons de rendu.
 */
export function pruneOutOfRange(
  groups: ProjectGroup[],
  range: SessionRange,
  now: number,
): ProjectGroup[] {
  if (range === "all") return groups
  const start = rangeStart(range, now)
  return groups.filter((group) => group.sessions.some((session) => session.updatedAt >= start))
}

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
 * La fenêtre de lecture appliquée **au repos** : la période choisie sur le rail, et l'instant courant.
 *
 * Elle borne ce qui est montré avant le dépliage, jamais ce que « read more » révèle : le contrôle
 * ouvre le dossier entier, toutes époques confondues. Omise, la fenêtre est « all time ».
 */
export type SliceWindow = { range: SessionRange; now: number }

/**
 * Découpe les sessions d'un dossier ouvert : dix visibles au plus, le reste derrière « read more ».
 *
 * **Déplié, c'est le dossier entier** — la fenêtre ne s'applique plus, sinon les sessions anciennes
 * n'auraient aucun chemin vers l'écran. Le compte annoncé est le nombre exact de sessions encore
 * cachées, donc `sessions.length - shown.length`, jamais une constante.
 *
 * **L'active est toujours montrée**, même au-delà des dix, et même hors fenêtre. Sans cette règle,
 * replier une liste faisait disparaître la session qu'on est en train de lire : le rail ne disait
 * plus où l'on est. Elle s'ajoute en fin de tranche visible, à sa place dans l'ordre d'activité.
 */
export function sliceSessions(
  group: ProjectGroup,
  expanded: boolean,
  activeId?: string,
  window?: SliceWindow,
): Slice {
  if (expanded) return { shown: group.sessions, hiddenCount: 0 }

  const start = window ? rangeStart(window.range, window.now) : 0
  const pool = start === 0 ? group.sessions : group.sessions.filter((session) => session.updatedAt >= start)
  const shown = pool.slice(0, VISIBLE_SESSIONS)
  if (activeId && !shown.some((session) => session.id === activeId)) {
    const active =
      pool.find((session) => session.id === activeId) ?? group.sessions.find((session) => session.id === activeId)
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
 * Le libellé du contrôle « read more », ou `undefined` quand il n'a rien à révéler.
 *
 * Le compte affiché est le **nombre exact** de sessions encore cachées, toutes époques confondues :
 * un dossier de dix sessions ou moins n'affiche donc aucune commande. Déplié, le contrôle reste en
 * place (« show less ») pour que le retour existe toujours ; il disparaît si le dossier n'a jamais eu
 * de quoi se déplier — par exemple après suppression de sessions alors que l'état était retenu.
 */
export function moreLabel(total: number, hiddenCount: number, expanded: boolean): string | undefined {
  if (total <= VISIBLE_SESSIONS) return undefined
  if (expanded) return "show less"
  if (hiddenCount <= 0) return undefined
  return `read more (${hiddenCount})`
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
