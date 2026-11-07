import { getJSON, patchJSON } from "./client"
import type { Goal } from "../domain/goal"

/**
 * Lecture et écriture du **goal** d'une session.
 *
 * Les deux routes existent côté serveur et sont celles du reste du harnais (TUI `/goal-edit`, outil
 * `goal-contract`) — mesuré le 2026-11-07 :
 *  - lecture : `GET /session/:id`, champ `goalState` nullable ;
 *  - écriture : `PATCH /session/:id` avec `{ goalState }`, `UpdatePayload` portant
 *    `Schema.optional(Schema.NullOr(GoalState))`.
 *
 * Le `goalState` n'a pas de route dédiée : il voyage avec la session. C'est voulu côté serveur, on ne
 * crée donc pas d'endpoint ici.
 */

export async function readGoal(sessionId: string, signal?: AbortSignal): Promise<Goal | null> {
  const raw = await getJSON<{ goalState?: unknown }>(`/session/${sessionId}`, signal)
  return narrow(raw?.goalState)
}

/**
 * Écrit le contrat. `null` l'efface — cas réel quand une session repart d'un objectif vierge, et le
 * serveur le traite explicitement (`goalState === null` → `setGoalState(…, null)`).
 */
export async function writeGoal(sessionId: string, goal: Goal | null, signal?: AbortSignal): Promise<void> {
  await patchJSON(`/session/${sessionId}`, { goalState: goal }, signal)
}

/**
 * Ne garde que ce que l'écran sait lire. Un `goalState` malformé rend `null` plutôt qu'un objet à
 * moitié rempli : mieux vaut « pas de goal » qu'un formulaire qui ment sur ce qui existe.
 */
function narrow(raw: unknown): Goal | null {
  if (!raw || typeof raw !== "object") return null
  const value = raw as Record<string, unknown>
  const goal = typeof value.goal === "string" ? value.goal : ""
  if (goal.trim().length === 0) return null
  return {
    status: (value.status as Goal["status"]) ?? "draft",
    source: value.source === "user" ? "user" : "auto",
    goal,
    dod: strings(value.dod),
    outOfScope: strings(value.outOfScope),
    deliverable: value.deliverable as Goal["deliverable"],
    compressed: typeof value.compressed === "string" ? value.compressed : undefined,
    anchorUserID: typeof value.anchorUserID === "string" ? value.anchorUserID : undefined,
    version: typeof value.version === "number" ? value.version : 0,
    updatedAt: typeof value.updatedAt === "number" ? value.updatedAt : 0,
  }
}

function strings(raw: unknown): string[] {
  return Array.isArray(raw) ? raw.filter((entry): entry is string => typeof entry === "string") : []
}
