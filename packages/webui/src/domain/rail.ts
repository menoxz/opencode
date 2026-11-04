import type { ApiProject, ApiSession } from "../transport/rail"

/**
 * La projection du rail — **pure** : aucun DOM, aucun Solid, aucune requête.
 *
 * C'est ici que se décide ce qui s'affiche, et nulle part ailleurs (ADR-014). Trois conséquences
 * directes, mesurées le 2026-11-03 sur la machine réelle :
 *  - `/session` rend **plusieurs centaines** de sessions dont la majorité est ancienne. Les montrer
 *    toutes fait un rail de 2 000 lignes qui ne se parcourt pas : on garde les projets les plus
 *    récents, et un budget explicite par projet ;
 *  - le nom d'un projet n'est pas donné par l'API : c'est le dernier segment de son `worktree`
 *    (`C:/jeanluc/opencode-fork` → `opencode-fork`). Un chemin Windows finit par un antislash, un
 *    chemin POSIX par un slash — les deux sont traités, sinon un projet s'appellerait `C:` ;
 *  - une session peut désigner un projet absent de `/project` (projet supprimé, ou `projectID`
 *    manquant). Elle n'est pas perdue : elle est groupée sous son dossier, ou sous « Unknown ».
 */

export type RailSession = {
  id: string
  title: string
  /** Horodatage de dernière activité, en ms. */
  updatedAt: number
  /** Une action tourne sur cette session (`GET /session/status`). */
  busy: boolean
}

export type RailProject = {
  id: string
  name: string
  /**
   * Le dossier du projet, quand il est connaissable : c'est ce que « copier le chemin » copie et ce
   * que « restreindre à ce dossier » filtre. `""` quand le serveur n'en donne aucun — on n'affiche
   * alors pas l'action, plutôt que d'en inventer un.
   */
  path: string
  sessions: RailSession[]
}

/** Projets affichés au maximum. Au-delà, le rail n'aide plus : on cherche, on ne parcourt pas. */
export const MAX_PROJECTS = 20

/** Sessions conservées par projet. L'affichage en montre 3, le reste est derrière « Show more ». */
export const MAX_SESSIONS_PER_PROJECT = 25

const UNKNOWN_PROJECT = "Unknown"
const UNTITLED = "Untitled session"

/** Dernier segment d'un chemin, quel que soit le séparateur. Chaîne vide si le chemin n'en a pas. */
export function baseName(path: string | undefined): string {
  if (!path) return ""
  const trimmed = path.replace(/[\\/]+$/, "")
  if (!trimmed) return ""
  const parts = trimmed.split(/[\\/]/)
  return parts[parts.length - 1] ?? ""
}

/**
 * Le nom affiché d'un projet : son dossier, sinon son identifiant, sinon « Unknown ».
 *
 * L'identifiant n'est pas un nom : `e4ff30015aacfe588ea8bfee4da97a1b2b1468aa` à l'écran ne dit rien.
 * Il reste le dernier recours, pour qu'une entrée ne soit jamais anonyme.
 */
export function projectName(project: ApiProject | undefined, sessions: ApiSession[]): string {
  const fromWorktree = baseName(project?.worktree)
  if (fromWorktree) return fromWorktree
  const fromDirectory = sessions.map((session) => baseName(session.directory)).find((name) => name.length > 0)
  if (fromDirectory) return fromDirectory
  if (project?.id && project.id !== "global") return project.id
  return UNKNOWN_PROJECT
}

/** L'horodatage d'une session : `updated`, puis `created`, puis 0 — jamais `NaN`. */
export function sessionTime(session: ApiSession): number {
  const value = session.time?.updated ?? session.time?.created ?? 0
  return Number.isFinite(value) ? value : 0
}

/**
 * Un dossier sans session n'apparaît que s'il a bougé dans cette fenêtre : au-delà, la ligne ne
 * désigne plus un espace de travail, seulement un vestige. Trente jours, parce que c'est l'ordre de
 * grandeur d'un projet qu'on reprend — pas une session qu'on rouvre.
 */
export const RECENT_WINDOW_MS = 30 * 24 * 60 * 60 * 1000

/**
 * La clé d'un espace de travail : **un dossier**, normalisé.
 *
 * C'est le correctif du 2026-11-03, et il est mesuré : sur la machine réelle, les 189 sessions
 * portaient **toutes le même `projectID`** alors que leurs `directory` différaient (`C:\jeanluc` 141,
 * `app_manager` 32, `boutik` 8, `intégrationATD` 8). Grouper par projet repliait donc quatre dossiers
 * en une seule ligne « jeanluc », et la sidebar ne montrait plus qu'un espace de travail. Le dossier
 * est ce que l'utilisateur voit ; l'identifiant de projet est une clé interne.
 */
export function workspaceKey(path: string): string {
  return path.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase()
}

/**
 * Regroupe les sessions **par dossier**, y ajoute les dossiers que le serveur connaît comme espaces de
 * travail, trie et borne.
 *
 * Ordre : par activité la plus récente (session, sinon projet). Un dossier **sans session** apparaît
 * s'il a bougé dans `RECENT_WINDOW_MS` — c'est ce qui fait vivre une sidebar où l'on vient d'ouvrir
 * un dossier et où l'on n'a pas encore de session dedans.
 *
 * `busyIds` est une **entrée supplémentaire** et non un calcul : le statut vient d'une autre route
 * (`/session/status`), qui peut échouer sans que la liste échoue. Un ensemble vide est donc un cas
 * normal, pas une erreur.
 */
export function projectRail(
  sessions: ApiSession[],
  projects: ApiProject[],
  busyIds: ReadonlySet<string> = new Set(),
  extraPaths: readonly string[] = [],
  now: number = Date.now(),
): RailProject[] {
  type Draft = { key: string; path: string; name: string; bucket: ApiSession[]; time: number; pinned?: boolean }

  const drafts = new Map<string, Draft>()

  const ensure = (path: string, fallback: string, time: number): Draft => {
    const key = workspaceKey(path) || `id:${fallback}`
    const found = drafts.get(key)
    if (found) {
      found.time = Math.max(found.time, time)
      return found
    }
    const draft: Draft = { key, path, name: baseName(path) || fallback, bucket: [], time }
    drafts.set(key, draft)
    return draft
  }

  // 1. Ce que le serveur tient pour un espace de travail. Le projet « global » (`worktree: "/"`) n'en
  //    est pas un : il ne désigne aucun dossier, et « copier / » ne sert à rien.
  for (const project of projects) {
    const path = project.worktree ?? ""
    if (!path || baseName(path).length === 0) continue
    const updated = project.time?.updated
    ensure(path, projectName(project, []), Number.isFinite(updated) ? (updated as number) : 0)
  }

  // 2. Les dossiers **ajoutés à la main**. Un dossier neuf n'a ni projet serveur ni session : sans cette
  //    entrée il n'apparaîtrait nulle part, et le geste « + » ne produirait rien de visible. `pinned`
  //    les protège du filtre de récence plus bas — un dossier qu'on vient de choisir n'est pas périmé.
  for (const path of extraPaths) {
    const trimmed = path.trim()
    if (trimmed.length === 0) continue
    const draft = ensure(trimmed, baseName(trimmed) || UNKNOWN_PROJECT, 0)
    draft.pinned = true
  }

  // 3. Les sessions, rattachées à leur dossier — jamais à leur projet.
  for (const session of sessions) {
    const time = sessionTime(session)
    const path = session.directory ?? ""
    const draft = path
      ? ensure(path, UNKNOWN_PROJECT, time)
      : ensure(`?project=${session.projectID ?? ""}`, UNKNOWN_PROJECT, time)
    draft.bucket.push(session)
    draft.time = Math.max(draft.time, time)
  }

  return [...drafts.values()]
    .filter((draft) => draft.pinned === true || draft.bucket.length > 0 || draft.time >= now - RECENT_WINDOW_MS)
    .sort((a, b) => b.time - a.time)
    .slice(0, MAX_PROJECTS)
    .map((draft) => ({
      id: draft.key,
      name: draft.name,
      path: draft.path,
      sessions: [...draft.bucket]
        .sort((a, b) => sessionTime(b) - sessionTime(a))
        .slice(0, MAX_SESSIONS_PER_PROJECT)
        .map((session) => ({
          id: session.id,
          title: session.title?.trim() || UNTITLED,
          updatedAt: sessionTime(session),
          busy: busyIds.has(session.id),
        })),
    }))
}

/**
 * Le dossier d'un projet : son `worktree`, sinon le dossier d'une de ses sessions, sinon `""`.
 *
 * Le `worktree` racine (`/`) ne compte pas : c'est le projet « global » du serveur, il ne désigne
 * aucun dossier de travail et « copier `/` » ne sert à rien.
 */
export function projectPath(project: ApiProject | undefined, sessions: ApiSession[]): string {
  const worktree = project?.worktree ?? ""
  if (worktree && baseName(worktree).length > 0) return worktree
  return sessions.map((session) => session.directory ?? "").find((directory) => directory.length > 0) ?? ""
}
