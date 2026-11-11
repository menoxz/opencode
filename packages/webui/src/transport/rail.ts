import { getJSON, TransportError } from "./client"

/**
 * Les deux routes dont le rail a besoin, et **rien de plus**.
 *
 * Le type retourné est un sous-ensemble **choisi** de la réponse du serveur : la session telle que
 * l'API la rend pèse 429 897 octets pour cette machine (mesuré le 2026-11-03), dont la quasi-totalité
 * (tokens, coût, résumés de diff, permissions) ne s'affiche pas dans le rail. On garde les cinq
 * champs qui servent, et on jette le reste **ici** : un écran ne doit jamais recevoir un objet de
 * transport brut (ADR-014).
 */

export type ApiSession = {
  id: string
  /** Projet auquel la session appartient. Absent sur les très vieilles sessions. */
  projectID?: string
  /** Dossier de travail de la session : c'est le repli quand le projet n'est pas listé. */
  directory?: string
  title?: string
  time?: { created?: number; updated?: number }
}

export type ApiProject = {
  id: string
  /** Chemin du dépôt ; son dernier segment est le nom affiché. */
  worktree?: string
  /**
   * Dernière activité connue du projet. Sert à dater un dossier **sans session** : sans elle, un
   * espace de travail récemment utilisé serait indistinguable d'un vestige, et le rail devrait soit
   * tout montrer, soit tout cacher.
   */
  time?: { created?: number; updated?: number }
}

export type RailPayload = {
  sessions: ApiSession[]
  projects: ApiProject[]
}

/** Réduit une réponse à ce que le rail regarde, sans faire confiance à sa forme. */
function narrowSession(raw: unknown): ApiSession | undefined {
  if (typeof raw !== "object" || raw === null) return undefined
  const value = raw as Record<string, unknown>
  if (typeof value.id !== "string") return undefined
  const time = typeof value.time === "object" && value.time !== null ? (value.time as Record<string, unknown>) : {}
  return {
    id: value.id,
    projectID: typeof value.projectID === "string" ? value.projectID : undefined,
    directory: typeof value.directory === "string" ? value.directory : undefined,
    title: typeof value.title === "string" ? value.title : undefined,
    time: {
      created: typeof time.created === "number" ? time.created : undefined,
      updated: typeof time.updated === "number" ? time.updated : undefined,
    },
  }
}

function narrowProject(raw: unknown): ApiProject | undefined {
  if (typeof raw !== "object" || raw === null) return undefined
  const value = raw as Record<string, unknown>
  if (typeof value.id !== "string") return undefined
  const time = typeof value.time === "object" && value.time !== null ? (value.time as Record<string, unknown>) : {}
  return {
    id: value.id,
    worktree: typeof value.worktree === "string" ? value.worktree : undefined,
    time: {
      created: typeof time.created === "number" ? time.created : undefined,
      updated: typeof time.updated === "number" ? time.updated : undefined,
    },
  }
}

function asArray(raw: unknown, path: string): unknown[] {
  if (!Array.isArray(raw)) throw new TransportError(`Expected an array on ${path}`, path)
  return raw
}

/**
 * Charge le rail : projets, et sessions de **chaque dossier**, sans en perdre.
 *
 * **Ce que la route fait vraiment — mesuré le 2026-11-08, base de 1095 sessions :**
 *
 *  1. `GET /session` sans filtre est **borné au projet de l'instance** : 192 entrées, 4 dossiers, et
 *     un `limit` plus grand n'y change rien (500, 1000, 5000 → 192). C'est la couverture des
 *     sous-dossiers du projet courant (`C:\jeanluc\app_manager`, `C:\jeanluc\boutik`…), qu'un appel
 *     par `directory` **perd** : ne garder que les worktrees listait ces dossiers vides.
 *  2. `?directory=<chemin>` compare les chaînes **exactement** : `C:\jeanluc\boutikV2` rend 8
 *     sessions, `C:/jeanluc/boutikV2` rend 0. Les `worktree` de `/project` sont écrits dans les deux
 *     conventions, donc la moitié des projets ne répondait rien.
 *  3. `roots=true` écarte les sous-sessions (477 sur 1095), que le rail n'a jamais affichées.
 *
 * D'où les deux familles d'appels : un global borné (les sous-dossiers du projet courant) et un par
 * worktree **normalisé en antislash** (les autres projets). Les identifiants sont dédupliqués : le
 * premier appel contient déjà les sessions des worktrees qu'il couvre.
 *
 * Un appel qui échoue ne fait pas échouer le rail : ses sessions manquent, le reste s'affiche. Sans
 * aucune réponse, il n'y a rien à montrer — c'est la seule erreur qui remonte.
 */
/**
 * Les dossiers de travail des projets connus — la forme que le serveur compare **exactement**.
 *
 * Extrait de `fetchRail` le 2026-11-11 : le statut des sessions (`/session/status`) exige le même
 * paramètre `directory`, et sans lui il répond `{}` — ce qui faisait croire qu'aucune session ne
 * travaillait. Deux appels, une seule dérivation.
 */
export function projectDirectories(projects: readonly ApiProject[]): string[] {
  return [
    ...new Set(
      projects
        .map((project) => project.worktree?.trim() ?? "")
        // Le worktree racine (`/`) est le projet « global » : il ne désigne aucun dossier de travail.
        .filter((worktree) => worktree.length > 0 && worktree !== "/")
        // La comparaison du serveur est exacte : `C:/a/b` ne trouve pas `C:\a\b`.
        .map((worktree) => (worktree.includes("/") ? worktree.replace(/\//g, "\\") : worktree))
        // Un antislash doublé (`C:\\jeanluc`) ne correspond à rien non plus.
        .map((worktree) => worktree.replace(/\\\\/g, "\\")),
    ),
  ]
}
/** Les dossiers de travail à partir de la réponse brute de `/project` — pour les appelants qui n'ont
 *  que le JSON (statut des sessions). */
export function directoriesFromRaw(raw: unknown): string[] {
  const projects = (Array.isArray(raw) ? raw : [])
    .map(narrowProject)
    .filter((entry): entry is ApiProject => entry !== undefined)
  return projectDirectories(projects)
}
export async function fetchRail(signal?: AbortSignal): Promise<RailPayload> {
  const projectsRaw = await getJSON<unknown>("/project", signal).catch(() => [] as unknown[])
  const projects = (Array.isArray(projectsRaw) ? projectsRaw : [])
    .map(narrowProject)
    .filter((entry): entry is ApiProject => entry !== undefined)

  const directories = projectDirectories(projects)

  const queries = [
    // Borné au projet de l'instance : c'est ce qui rend visibles `app_manager`, `boutik` et les
    // autres sous-dossiers, qu'aucun worktree de `/project` ne désigne.
    "/session?roots=true",
    ...directories.map((directory) => `/session?directory=${encodeURIComponent(directory)}&roots=true`),
  ]

  const pages = await Promise.all(
    queries.map((query) =>
      getJSON<unknown>(query, signal).then(
        (raw) => asArray(raw, query),
        () => [] as unknown[],
      ),
    ),
  )

  const seen = new Set<string>()
  const sessions: ApiSession[] = []
  for (const page of pages) {
    for (const entry of page) {
      const session = narrowSession(entry)
      if (!session || seen.has(session.id)) continue
      seen.add(session.id)
      sessions.push(session)
    }
  }

  if (pages.every((page) => page.length === 0)) {
    throw new TransportError("Expected an array on /session", "/session")
  }

  return { sessions, projects }
}

/**
 * Crée une session — **une écriture réelle** sur le serveur, donc réservée à un geste de
 * l'utilisateur. Le corps est construit depuis le schéma publié par le serveur (`GET /doc` →
 * `session.create`), vérifié le 2026-11-03 : tous les champs sont facultatifs, `title` compris.
 * Le serveur rattache la session au projet de l'instance courante, il n'y a donc pas de dossier à
 * passer ici.
 */
/**
 * Créer une session vit désormais **ici** pour le seul cas qui en a besoin : l'écran de départ
 * (`app.tsx`, `onStart`), où la session naît au moment de l'envoi. La fonction homonyme de ce module a
 * été retirée le 2026-11-09 : `New session` ne crée plus de session vide pour ouvrir son fil, elle
 * ramène à l'écran de départ. Deux créations entretenues en parallèle auraient divergé sur les
 * paramètres — c'est déjà arrivé avec `directory`, que seule l'une des deux savait envoyer.
 */
