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
 * Charge le rail : sessions et projets, en parallèle.
 *
 * Une seule des deux routes peut échouer sans perdre l'ensemble : sans `/project`, les sessions
 * restent groupables par `directory` ; sans `/session`, il n'y a rien à montrer et c'est l'erreur
 * qu'on affiche. C'est pour cette raison que `/session` échoue et fait échouer l'appel, alors que
 * `/project` échoue en silence — un rail vide sans explication serait pire que pas de rail.
 */
export async function fetchRail(signal?: AbortSignal): Promise<RailPayload> {
  const [sessionsRaw, projectsRaw] = await Promise.all([
    getJSON<unknown>("/session", signal).then((raw) => asArray(raw, "/session")),
    getJSON<unknown>("/project", signal).catch(() => [] as unknown[]),
  ])

  const sessions = sessionsRaw.map(narrowSession).filter((entry): entry is ApiSession => entry !== undefined)
  const projects = (Array.isArray(projectsRaw) ? projectsRaw : [])
    .map(narrowProject)
    .filter((entry): entry is ApiProject => entry !== undefined)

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
