import { getJSON, postJSON } from "./client"
import { narrowPermission, narrowQuestion, type PermissionRequest, type QuestionRequest } from "../domain/stream"

/**
 * Les **contrôles** du fil : ce que l'agent demande à l'utilisateur.
 *
 * Deux familles, deux routes, vérifiées sur le serveur (`groups/permission.ts:11-44`,
 * `groups/question.ts:11-53`) et par appel réel (`GET /permission` → `[]`, `GET /question` → `[]`) :
 *
 * | Gestes | Route | Corps |
 * |---|---|---|
 * | permissions en attente | `GET /permission` | — |
 * | répondre à une permission | `POST /permission/{id}/reply` | `{reply: "once"｜"always"｜"reject"}` |
 * | questions en attente | `GET /question` | — |
 * | répondre à une question | `POST /question/{id}/reply` | `{answers: string[][]}` |
 * | écarter une question | `POST /question/{id}/reject` | — |
 *
 * Le `GET` initial compte : le flux ne rejoue pas ce qui s'est passé **avant** l'ouverture de la page.
 * Un agent déjà bloqué sur une permission n'apparaîtrait donc jamais à l'écran sans cette lecture.
 * C'est le même défaut que celui du fil : une surface qui ne montre que le futur d'un état est aveugle
 * à son présent.
 */

export async function listPermissions(signal?: AbortSignal): Promise<PermissionRequest[]> {
  const raw = await getJSON<unknown>("/permission", signal)
  if (!Array.isArray(raw)) return []
  return raw.flatMap((entry) => {
    const request = narrowPermission(entry)
    return request ? [request] : []
  })
}

export async function replyPermission(
  requestId: string,
  reply: "once" | "always" | "reject",
  signal?: AbortSignal,
): Promise<void> {
  await postJSON<unknown>(`/permission/${encodeURIComponent(requestId)}/reply`, { reply }, signal)
}

export async function listQuestions(signal?: AbortSignal): Promise<QuestionRequest[]> {
  const raw = await getJSON<unknown>("/question", signal)
  if (!Array.isArray(raw)) return []
  return raw.flatMap((entry) => {
    const request = narrowQuestion(entry)
    return request ? [request] : []
  })
}

/** Les réponses sont indexées **dans l'ordre des questions**, chaque réponse étant une liste de choix. */
export async function replyQuestion(requestId: string, answers: string[][], signal?: AbortSignal): Promise<void> {
  await postJSON<unknown>(`/question/${encodeURIComponent(requestId)}/reply`, { answers }, signal)
}

export async function rejectQuestion(requestId: string, signal?: AbortSignal): Promise<void> {
  await postJSON<unknown>(`/question/${encodeURIComponent(requestId)}/reject`, {}, signal)
}

/* Les deux réducteurs viennent de `domain/stream` : une seule vérité de forme, deux usages. */
