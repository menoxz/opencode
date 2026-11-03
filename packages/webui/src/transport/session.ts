import { deleteJSON, getJSON, patchJSON, postJSON, TransportError } from "./client"

/**
 * Les messages d'une session — lecture, envoi, suppression d'une session.
 *
 * Formes relevées sur le serveur le 2026-11-03, pas devinées :
 *  - `GET /session/{id}/message` rend `[{ info: { id, role, time }, parts: [...] }]` ;
 *  - `POST /session/{id}/message` (`session.prompt`) exige `parts` et **seulement** `parts` pour un
 *    message simple — tous les autres champs sont facultatifs ;
 *  - les parties utiles sont `text` ; `reasoning`, `step-start` et `tool` existent aussi, et c'est
 *    `domain/thread.ts` qui décide de ce qui s'affiche.
 *
 * Le sous-ensemble est **choisi** ici : une session réelle a rendu 14 parties pour un message, dont
 * un raisonnement de 1 800 mots. Un écran ne reçoit jamais l'objet brut du transport (ADR-014).
 */

export type ApiPart = {
  type: string
  text?: string
}

export type ApiMessage = {
  info?: {
    id?: string
    role?: string
    time?: { created?: number; completed?: number }
  }
  parts: ApiPart[]
}

export type ApiSessionInfo = {
  id: string
  title?: string
  directory?: string
  projectID?: string
  time?: { created?: number; updated?: number }
}

function asArray(raw: unknown, path: string): unknown[] {
  if (!Array.isArray(raw)) throw new TransportError(`Expected an array on ${path}`, path)
  return raw
}

function narrowPart(raw: unknown): ApiPart | undefined {
  if (typeof raw !== "object" || raw === null) return undefined
  const value = raw as Record<string, unknown>
  if (typeof value.type !== "string") return undefined
  return { type: value.type, text: typeof value.text === "string" ? value.text : undefined }
}

function narrowMessage(raw: unknown): ApiMessage | undefined {
  if (typeof raw !== "object" || raw === null) return undefined
  const value = raw as Record<string, unknown>
  const info = typeof value.info === "object" && value.info !== null ? (value.info as Record<string, unknown>) : {}
  const time = typeof info.time === "object" && info.time !== null ? (info.time as Record<string, unknown>) : {}
  const parts = Array.isArray(value.parts)
    ? value.parts.map(narrowPart).filter((part): part is ApiPart => part !== undefined)
    : []

  return {
    info: {
      id: typeof info.id === "string" ? info.id : undefined,
      role: typeof info.role === "string" ? info.role : undefined,
      time: {
        created: typeof time.created === "number" ? time.created : undefined,
        completed: typeof time.completed === "number" ? time.completed : undefined,
      },
    },
    parts,
  }
}

function narrowSessionInfo(raw: unknown): ApiSessionInfo {
  const value = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>
  const time = typeof value.time === "object" && value.time !== null ? (value.time as Record<string, unknown>) : {}
  return {
    id: typeof value.id === "string" ? value.id : "",
    title: typeof value.title === "string" ? value.title : undefined,
    directory: typeof value.directory === "string" ? value.directory : undefined,
    projectID: typeof value.projectID === "string" ? value.projectID : undefined,
    time: {
      created: typeof time.created === "number" ? time.created : undefined,
      updated: typeof time.updated === "number" ? time.updated : undefined,
    },
  }
}

/** Les messages d'une session, du plus ancien au plus récent. */
export async function listMessages(sessionId: string, signal?: AbortSignal): Promise<ApiMessage[]> {
  const path = `/session/${encodeURIComponent(sessionId)}/message`
  const raw = await getJSON<unknown>(path, signal)
  return asArray(raw, path)
    .map(narrowMessage)
    .filter((message): message is ApiMessage => message !== undefined)
}

/** Envoie un message. **Écriture** : ne part que d'un geste de l'utilisateur. */
export async function sendPrompt(sessionId: string, text: string, signal?: AbortSignal): Promise<void> {
  const path = `/session/${encodeURIComponent(sessionId)}/message`
  await postJSON<unknown>(path, { parts: [{ type: "text", text }] }, signal)
}

/** Une session seule — utile quand la route nomme un identifiant absent de la liste. */
export async function getSession(sessionId: string, signal?: AbortSignal): Promise<ApiSessionInfo> {
  const path = `/session/${encodeURIComponent(sessionId)}`
  return narrowSessionInfo(await getJSON<unknown>(path, signal))
}

/**
 * Supprime une session. **Écriture destructive** : elle n'est appelée que derrière une confirmation
 * en deux temps dans le rail (`parts/ProjectBlock.tsx`), jamais depuis un simple survol.
 */
export async function deleteSession(sessionId: string, signal?: AbortSignal): Promise<void> {
  await deleteJSON<unknown>(`/session/${encodeURIComponent(sessionId)}`, signal)
}

/**
 * Renomme une session. `PATCH /session/{id}` accepte `title` (relevé sur l'OpenAPI le 2026-11-03 :
 * `title, permission, time, goalState`).
 *
 * Un titre vide est refusé **ici** plutôt qu'envoyé : le serveur l'accepterait, et la ligne
 * deviendrait muette dans le rail — un défaut qu'on ne peut plus cliquer puisqu'il n'a plus de nom.
 */
export async function renameSession(sessionId: string, title: string, signal?: AbortSignal): Promise<void> {
  const clean = title.trim()
  if (!clean) throw new TransportError("A session needs a name", `/session/${sessionId}`)
  await patchJSON<unknown>(`/session/${encodeURIComponent(sessionId)}`, { title: clean }, signal)
}

/**
 * Les sessions en cours de travail — `GET /session/status`.
 *
 * Mesuré le 2026-11-03 : la route rend `{}` sur une instance au repos. La **forme** d'une entrée
 * occupée n'a donc pas été observée ; c'est pourquoi seule la **présence de la clé** est exploitée :
 * une session dont l'identifiant apparaît est en cours, quel que soit le contenu. Inventer ici la
 * forme d'un objet qu'on n'a pas vu produirait une interface qui se trompe en silence.
 */
export async function fetchBusySessionIds(signal?: AbortSignal): Promise<Set<string>> {
  const raw = await getJSON<unknown>("/session/status", signal)
  if (typeof raw !== "object" || raw === null) return new Set()
  return new Set(Object.keys(raw as Record<string, unknown>).filter((key) => key.length > 0))
}
