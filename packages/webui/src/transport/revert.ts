/**
 * Le **point de reprise** d'une session — `POST /session/{id}/revert` et `/unrevert`.
 *
 * Contrat relevé dans `docs/context/revert-api.md` (F1–F11, relevé du 2026-11-20), pas deviné :
 *  - `revert` : corps `{ messageID: string; partID?: string }`, réponse `200` → `Session` ;
 *  - `unrevert` : **aucun corps**, réponse `200` → `Session` ;
 *  - erreurs déclarées `400`, `404`, `409` (`SessionBusyError`).
 *
 * Deux choses que ce fichier refuse :
 *  - **deviner** un corps : `partID` est omis quand l'appelant ne le donne pas, plutôt qu'envoyé vide —
 *    une chaîne vide désignerait une partie qui n'existe pas ;
 *  - **avaler** l'erreur : une réponse non-OK lève, avec son statut **et** le message du serveur.
 *
 * Ce dernier point est la raison pour laquelle ces deux routes n'empruntent pas `postJSON` : le client
 * commun jette le corps d'une réponse en erreur (`client.ts:75-77`), donc un `409` n'y dirait que
 * « HTTP 409 » et perdrait le « Session is busy » qui explique à l'utilisateur ce qui se passe. La
 * discipline du client est reprise ici à l'identique (réseau, `content-type`, JSON malformé) ; la
 * seule addition est la lecture du corps d'erreur. Voir `revert.test.ts`.
 */

import { TransportError } from "./client"
import type { ApiSessionInfo } from "./session"

/**
 * Le marqueur tel que le serveur le range dans `Session.revert` (`session/session.ts:202`) :
 * `{ messageID, partID?, snapshot?, diff? }`. `snapshot` et `diff` sont conservés tels quels — ils
 * décrivent des fichiers, et leur forme n'a pas été relevée ici : les typer serait une supposition.
 */
export type SessionRevertMarker = {
  messageID: string
  partID?: string
  snapshot?: string
  diff?: unknown
}

/** La session rendue par les deux routes : la même que `ApiSessionInfo`, plus le marqueur. */
export type RevertSession = ApiSessionInfo & { revert?: SessionRevertMarker }

function record(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : undefined
}

function marker(raw: unknown): SessionRevertMarker | undefined {
  const value = record(raw)
  const messageID = typeof value?.messageID === "string" ? value.messageID.trim() : ""
  if (!value || messageID.length === 0) return undefined
  return {
    messageID,
    partID: typeof value.partID === "string" ? value.partID : undefined,
    snapshot: typeof value.snapshot === "string" ? value.snapshot : undefined,
    diff: value.diff,
  }
}

/**
 * Le texte que le serveur joint à une erreur. Même ordre de pertinence que `domain/thread.ts#errorText` :
 * le message détaillé d'abord, puis le message brut, puis le nom de l'erreur. Absent, il n'y a rien à
 * ajouter — mais l'erreur est levée quand même, avec son statut.
 */
function serverMessage(raw: unknown): string | undefined {
  const value = record(raw)
  if (!value) return undefined
  const data = record(value.data)
  for (const candidate of [data?.message, value.message, value.name]) {
    if (typeof candidate === "string" && candidate.trim().length > 0) return candidate.trim()
  }
  return undefined
}

async function readBody(response: Response): Promise<unknown> {
  try {
    return await response.json()
  } catch {
    // Un corps d'erreur illisible ne remplace pas l'erreur : le statut reste la vérité, le texte est
    // un bonus. Rien n'est avalé — l'appelant lève dans tous les cas.
    return undefined
  }
}

function narrowSession(raw: unknown, path: string): RevertSession {
  const value = record(raw)
  const id = typeof value?.id === "string" ? value.id : ""
  if (id.length === 0) throw new TransportError(`POST ${path} did not return a session`, path)
  const time = record(value?.time) ?? {}
  return {
    id,
    title: typeof value?.title === "string" ? value.title : undefined,
    directory: typeof value?.directory === "string" ? value.directory : undefined,
    projectID: typeof value?.projectID === "string" ? value.projectID : undefined,
    time: {
      created: typeof time.created === "number" ? time.created : undefined,
      updated: typeof time.updated === "number" ? time.updated : undefined,
    },
    revert: marker(value?.revert),
  }
}

/** Un `POST` sur une route de session, avec le corps d'erreur du serveur conservé. */
async function postSessionAction(path: string, body: unknown, signal?: AbortSignal): Promise<unknown> {
  let response: Response
  try {
    response = await fetch(path, {
      method: "POST",
      signal,
      headers:
        body === undefined
          ? { accept: "application/json" }
          : { accept: "application/json", "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch (cause) {
    if (signal?.aborted) throw cause
    throw new TransportError(`Network error on POST ${path}`, path)
  }

  if (!response.ok) {
    const detail = serverMessage(await readBody(response))
    throw new TransportError(`HTTP ${response.status} on POST ${path}${detail ? ` — ${detail}` : ""}`, path, response.status)
  }

  const type = response.headers.get("content-type") ?? ""
  if (!type.includes("application/json")) {
    // Le cas mesuré sur les autres routes : un `200` avec `text/html` (préfixe absent du proxy Vite).
    throw new TransportError(`Expected JSON on POST ${path}, received ${type || "no content-type"}`, path, response.status)
  }

  try {
    return await response.json()
  } catch {
    throw new TransportError(`Malformed JSON on POST ${path}`, path, response.status)
  }
}

/**
 * Marque un point de reprise dans la session. **Écriture** : ne part que d'un geste de l'utilisateur.
 *
 * Effet serveur, à ne pas confondre avec une suppression (`revert-api.md` F19–F27) : un marqueur est
 * écrit, aucun message n'est retiré du fil ; la purge appartient à `cleanup`, au prochain prompt.
 * Ce fichier ne décide pas quand appeler : il sait seulement le faire échouer proprement.
 */
export async function revertSession(
  sessionId: string,
  messageID: string,
  partID?: string,
  signal?: AbortSignal,
): Promise<RevertSession> {
  const path = `/session/${encodeURIComponent(sessionId)}/revert`
  const target = messageID.trim()
  if (target.length === 0) throw new TransportError("A revert needs a message id", path)

  const body: { messageID: string; partID?: string } = { messageID: target }
  const part = partID?.trim()
  if (part) body.partID = part

  return narrowSession(await postSessionAction(path, body, signal), path)
}

/**
 * Efface le marqueur et restaure les fichiers. **Écriture** — et un piège à connaître : `unrevert` ne
 * recrée pas les messages déjà purgés par `cleanup` (`revert-api.md` F41–F42). L'écran ne doit donc
 * jamais annoncer un retour arrière complet à partir de cet appel seul.
 */
export async function unrevertSession(sessionId: string, signal?: AbortSignal): Promise<RevertSession> {
  const path = `/session/${encodeURIComponent(sessionId)}/unrevert`
  return narrowSession(await postSessionAction(path, undefined, signal), path)
}
