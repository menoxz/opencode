import { getJSON } from "./client"
import type { Todo, TodoPriority, TodoStatus } from "../domain/todo"

/**
 * Les tâches d'une session — `GET /session/:id/todo` (`session/todo.ts:20-27`).
 *
 * Le serveur rend un tableau nu : `{ content, status, priority }`. Il n'existe pas d'identifiant de
 * tâche, donc la clé d'affichage est la position — deux tâches de même libellé restent distinctes.
 *
 * **Aucun tri n'est fait ici**, ni ici ni au rendu : l'ordre du serveur est celui du plan, et le
 * réordonner ferait diverger l'affichage de la progression réelle.
 */

const STATUSES: readonly TodoStatus[] = ["pending", "in_progress", "completed", "cancelled"]
const PRIORITIES: readonly TodoPriority[] = ["high", "medium", "low"]

function narrow(raw: unknown): Todo | undefined {
  if (typeof raw !== "object" || raw === null) return undefined
  const value = raw as Record<string, unknown>
  const content = typeof value.content === "string" ? value.content.trim() : ""
  if (content.length === 0) return undefined
  // Un statut ou une priorité inconnus ne doivent pas faire disparaître la tâche : on retombe sur la
  // valeur la plus neutre. Perdre une ligne est pire qu'afficher une priorité approximative.
  const status = STATUSES.includes(value.status as TodoStatus) ? (value.status as TodoStatus) : "pending"
  const priority = PRIORITIES.includes(value.priority as TodoPriority)
    ? (value.priority as TodoPriority)
    : "medium"
  return { content, status, priority }
}

export async function listTodos(sessionId: string, signal?: AbortSignal): Promise<Todo[]> {
  const raw = await getJSON<unknown>(`/session/${sessionId}/todo`, signal)
  if (!Array.isArray(raw)) return []
  return raw
    .map(narrow)
    .filter((todo): todo is Todo => todo !== undefined)
}
