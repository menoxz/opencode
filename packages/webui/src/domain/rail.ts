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
 * Regroupe les sessions par projet, trie, et borne.
 *
 * Ordre : projets par activité la plus récente, sessions par activité la plus récente. Un projet
 * sans session n'apparaît pas — une ligne qui ne s'ouvre sur rien est du bruit.
 *
 * `busyIds` est une **entrée supplémentaire** et non un calcul : le statut vient d'une autre route
 * (`/session/status`), qui peut échouer sans que la liste échoue. Un ensemble vide est donc un cas
 * normal, pas une erreur.
 */
export function projectRail(sessions: ApiSession[], projects: ApiProject[], busyIds: ReadonlySet<string> = new Set()): RailProject[] {
  const byId = new Map<string, ApiProject>()
  for (const project of projects) byId.set(project.id, project)

  const buckets = new Map<string, ApiSession[]>()
  for (const session of sessions) {
    const key = session.projectID ?? `dir:${session.directory ?? ""}`
    const bucket = buckets.get(key)
    if (bucket) bucket.push(session)
    else buckets.set(key, [session])
  }

  const out: RailProject[] = []
  for (const [key, bucket] of buckets) {
    const project = byId.get(key)
    const ordered = [...bucket].sort((a, b) => sessionTime(b) - sessionTime(a)).slice(0, MAX_SESSIONS_PER_PROJECT)
    out.push({
      id: key,
      name: projectName(project, bucket),
      path: projectPath(project, bucket),
      sessions: ordered.map((session) => ({
        id: session.id,
        title: session.title?.trim() || UNTITLED,
        updatedAt: sessionTime(session),
        busy: busyIds.has(session.id),
      })),
    })
  }

  return out
    .sort((a, b) => (b.sessions[0]?.updatedAt ?? 0) - (a.sessions[0]?.updatedAt ?? 0))
    .slice(0, MAX_PROJECTS)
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
