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

/**
 * **Aucun plafond par projet** (décidé avec le « read more » du 2026-11-10).
 *
 * La projection coupait à 25 sessions : le dépliage d'un dossier n'aurait alors jamais montré que ces
 * 25, alors qu'il promet « toutes les sessions du dossier, toutes époques confondues ». Le volume du
 * rail ne vient pas de là — il vient de ce qui est **affiché**, et l'affichage en montre dix jusqu'au
 * clic (`VISIBLE_SESSIONS`, `screens/rail/model.ts`). Le plafond ne protégeait donc plus rien.
 */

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
 * Ordre : par activité la plus récente (session, sinon projet). Un dossier **sans session** n'est
 * montré que s'il a été ajouté à la main : `/project` tient des dossiers qui n'ont jamais eu de
 * session, et les afficher faisait lire quatorze lignes vides comme des sessions perdues (mesuré le
 * 2026-11-08).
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
): RailProject[] {
  type Draft = {
    key: string
    path: string
    name: string
    bucket: ApiSession[]
    pinned?: boolean
    /** D'où vient ce dossier : serveur, ajout manuel, ou simple révélation par une session. */
    origin: "server" | "pinned" | "session"
  }

  const drafts = new Map<string, Draft>()

  /**
   * Crée le dossier s'il n'existe pas, le rend sinon.
   *
   * **Pas d'horodatage, donc pas de tri par activité** (correctif du 2026-11-09). La version
   * précédente gardait un `time` maximal et triait les dossiers dessus : créer une session dans un
   * dossier le faisait remonter en première position, et toute la liste semblait se réorganiser sous le
   * curseur. L'ordre est désormais celui de la **découverte** — projets serveur, puis dossiers ajoutés,
   * puis ceux que seules les sessions révèlent — et une session neuve n'y change rien : elle rejoint un
   * dossier qui existe déjà, ou s'ajoute à la fin si elle en révèle un.
   */
  const ensure = (path: string, fallback: string, origin: Draft["origin"]): Draft => {
    const key = workspaceKey(path) || `id:${fallback}`
    const found = drafts.get(key)
    if (found) return found
    const draft: Draft = { key, path, name: baseName(path) || fallback, bucket: [], origin }
    drafts.set(key, draft)
    return draft
  }

  // 1. Ce que le serveur tient pour un espace de travail. Le projet « global » (`worktree: "/"`) n'en
  //    est pas un : il ne désigne aucun dossier, et « copier / » ne sert à rien.
  for (const project of projects) {
    const path = project.worktree ?? ""
    if (!path || baseName(path).length === 0) continue
    ensure(path, projectName(project, []), "server")
  }

  // 2. Les dossiers **ajoutés à la main**. Un dossier neuf n'a ni projet serveur ni session : sans cette
  //    entrée il n'apparaîtrait nulle part, et le geste « + » ne produirait rien de visible. `pinned`
  //    les protège du filtre de récence plus bas — un dossier qu'on vient de choisir n'est pas périmé.
  for (const path of extraPaths) {
    const trimmed = path.trim()
    if (trimmed.length === 0) continue
    const draft = ensure(trimmed, baseName(trimmed) || UNKNOWN_PROJECT, "pinned")
    draft.pinned = true
  }

  // 3. Les sessions, rattachées à leur dossier — jamais à leur projet.
  for (const session of sessions) {
    const path = session.directory ?? ""
    const draft = path
      ? ensure(path, UNKNOWN_PROJECT, "session")
      : ensure(`?project=${session.projectID ?? ""}`, UNKNOWN_PROJECT, "session")
    draft.bucket.push(session)
  }

  return [...drafts.values()]
    /**
     * Seuls les dossiers **avec au moins une session**, ou ajoutés à la main (`pinned`).
     *
     * **Mesuré le 2026-11-08, et c'est le défaut signalé :** `/project` tient 27 espaces de travail
     * enregistrés, dont **14 n'ont aucune session en base** (`intellectLLM`, `notaire-cms`,
     * `auxiflow-frontend`, `claw-code`…). La règle précédente les gardait dès que leur date projet
     * tombait dans les trente jours : la sidebar montrait donc quatorze lignes vides, qu'on lisait
     * comme des sessions perdues alors qu'elles n'ont jamais existé. Un dossier vide n'apprend rien ;
     * s'il doit rester, c'est qu'on l'a ajouté exprès.
     */
    .filter((draft) => draft.pinned === true || draft.bucket.length > 0)
    /**
     * **L'ordre ne dépend plus de l'ordre des sessions reçues** (correctif du 2026-11-10).
     *
     * Les dossiers que seules les sessions révèlent étaient créés dans l'ordre du tableau : la
     * première session rencontrée pour un dossier fixait sa place. Supprimer la session la plus
     * récente — donc la première servie par le serveur — suffisait alors à faire **descendre le
     * dossier en fin de liste**, alors qu'une seule ligne avait disparu (mesuré : position 5 → 7
     * après un `DELETE`, sans aucun rechargement). Les dossiers déclarés (serveur, ajout manuel)
     * gardent leur ordre de découverte ; ceux des sessions sont rangés par chemin, ce qui est stable
     * quelle que soit la liste d'entrée. `sort` est stable : les déclarés ne bougent pas entre eux.
     */
    .sort((a, b) => {
      if (a.origin !== "session" && b.origin !== "session") return 0
      if (a.origin !== "session") return -1
      if (b.origin !== "session") return 1
      return a.key < b.key ? -1 : a.key > b.key ? 1 : 0
    })
    .slice(0, MAX_PROJECTS)
    .map((draft) => ({
      id: draft.key,
      name: draft.name,
      path: draft.path,
      sessions: [...draft.bucket]
        .sort((a, b) => sessionTime(b) - sessionTime(a))
        .map((session) => ({
          id: session.id,
          title: session.title?.trim() || UNTITLED,
          updatedAt: sessionTime(session),
          busy: busyIds.has(session.id),
        })),
    }))
}

/**
 * Réutilise l'objet de **tout dossier et de toute session inchangés** (partage de structure, 2026-11-11).
 *
 * Sans lui, `projectRail` rendait un objet neuf pour chaque ligne à **chaque** projection. `<For>`
 * compare par identité : le moindre recompute — le sondage `/session/status` toutes les 4 s suffit —
 * recréait tous les blocs du rail. Mesuré dans la page réelle : **28 nœuds retirés puis réinsérés toutes
 * les 4 s** dans `.rail-body`, ce qui faisait clignoter la liste alors que rien n'avait changé.
 *
 * La comparaison est champ par champ (les objets sortent d'une projection pure, donc comparables
 * valeur par valeur) et le tableau d'entrée **lui-même** est rendu identique quand rien n'a bougé, pour
 * que le mémo qui l'entoure ne propage pas un réveil inutile.
 */
export function reuseProjects(previous: readonly RailProject[], next: RailProject[]): RailProject[] {
  if (previous.length === 0) return next
  const known = new Map(previous.map((project) => [project.id, project]))
  let changed = next.length !== previous.length
  const out = next.map((project, index) => {
    const before = known.get(project.id)
    if (!before) {
      changed = true
      return project
    }
    const sessions = reuseSessions(before.sessions, project.sessions)
    if (before.name === project.name && before.path === project.path && sessions === before.sessions) {
      if (previous[index] !== before) changed = true
      return before
    }
    changed = true
    return { ...project, sessions }
  })
  return changed ? out : (previous as RailProject[])
}

/** Les entrées de session, même règle que `reuseProjects` : l'objet inchangé est gardé. */
function reuseSessions(previous: readonly RailSession[], next: RailSession[]): RailSession[] {
  if (previous.length === 0) return next
  const known = new Map(previous.map((session) => [session.id, session]))
  let changed = next.length !== previous.length
  const out = next.map((session, index) => {
    const before = known.get(session.id)
    if (before && before.title === session.title && before.updatedAt === session.updatedAt && before.busy === session.busy) {
      if (previous[index] !== before) changed = true
      return before
    }
    changed = true
    return session
  })
  return changed ? out : (previous as RailSession[])
}

/**
 * Deux ensembles d'identifiants portent-ils la même information ?
 *
 * Sert d'égalité à un mémo : `/session/status` rend un `Set` neuf à chaque sondage, donc l'identité
 * changeait toutes les 4 s sans qu'aucun identifiant ait bougé, et tout ce qui en dépendait se recalculait.
 */
export function sameIds(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  if (a === b) return true
  if (a.size !== b.size) return false
  for (const id of a) if (!b.has(id)) return false
  return true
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
