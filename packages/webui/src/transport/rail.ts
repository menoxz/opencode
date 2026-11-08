import { getJSON, postJSON, TransportError } from "./client"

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
 * Charge le rail : projets, puis **les sessions de chaque projet**.
 *
 * **Pourquoi par projet et non d'un appel global — mesuré le 2026-11-08.** `GET /session` sans
 * paramètre rend des sessions **scopées au projet de l'instance** : 100 entrées sur 4 dossiers, alors
 * que la base en contenait 618 racines. Le plafond n'était pas la cause (`?limit=1000` → 192,
 * `?roots=true&limit=5000` → 67 sur les mêmes 4 dossiers) : c'est le filtre. Les dossiers que la
 * sidebar affichait vides (`opencode-fork` 126 racines, `integration-atd` 66, `auxiflow` 15,
 * `boutikV2` 8) ne revenaient tout simplement jamais.
 *
 * La route accepte `directory` : un appel par projet connu rend ses sessions, et `roots=true` écarte
 * les sous-sessions (477 sur 1095 en base) que le rail n'a jamais affichées. Chaque appel est borné :
 * le rail montre au plus `MAX_SESSIONS_PER_PROJECT`, inutile d'en transporter quatre fois plus.
 *
 * Un projet dont la requête échoue ne fait pas échouer le rail : ses sessions manquent, le reste
 * s'affiche. Sans `/session` du tout, il n'y a rien à montrer — c'est la seule erreur qui remonte.
 */
export async function fetchRail(signal?: AbortSignal): Promise<RailPayload> {
  const projectsRaw = await getJSON<unknown>("/project", signal).catch(() => [] as unknown[])
  const projects = (Array.isArray(projectsRaw) ? projectsRaw : [])
    .map(narrowProject)
    .filter((entry): entry is ApiProject => entry !== undefined)

  const directories = [
    ...new Set(
      projects
        .map((project) => project.worktree?.trim() ?? "")
        // Le worktree racine (`/`) est le projet « global » : il ne désigne aucun dossier de travail.
        .filter((worktree) => worktree.length > 0 && worktree !== "/"),
    ),
  ]

  const queries = [
    // Le projet de l'instance n'est pas toujours listé dans `/project` : ce premier appel garantit que
    // la session courante reste visible même si la liste des projets est vide ou incomplète.
    "/session?roots=true",
    ...directories.map(
      (directory) => `/session?directory=${encodeURIComponent(directory)}&roots=true`,
    ),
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
export async function createSession(input: { title?: string } = {}, signal?: AbortSignal): Promise<ApiSession> {
  const raw = await postJSON<unknown>("/session", input, signal)
  const session = narrowSession(raw)
  if (!session) throw new TransportError("Malformed session in response", "/session")
  return session
}
