/**
 * Le **goal** d'une session : objectif, critères de done, hors-périmètre.
 *
 * Ce module ne rend rien et ne transporte rien : il décide **ce qu'on écrit** au serveur. C'est
 * nécessaire parce que `PATCH /session/:id` n'accepte pas un partiel — il veut un `GoalState`
 * **complet** (`session/goal-state.ts:36-57`) : `status`, `source`, `goal`, `dod`, `outOfScope`,
 * `version`, `updatedAt`, plus les champs facultatifs. Envoyer trois champs modifiés est donc refusé.
 *
 * Mesuré le 2026-11-07 : la route existe (`HttpApiEndpoint.patch("update", …)`), `UpdatePayload` porte
 * `goalState: Schema.optional(Schema.NullOr(GoalState))`, et le handler appelle `session.setGoalState`
 * — c'est le même service que la commande TUI `/goal-edit` et l'outil `goal-contract`.
 */

/** Les statuts que le serveur accepte (`goal-state.ts:37`). */
export type GoalStatus = "draft" | "pending_user" | "approved" | "edited" | "completed" | "skipped" | "blocked"

/** Ce que la mission doit livrer ; les règles de clôture en dépendent. */
export type GoalDeliverable = "answer" | "audit" | "plan" | "implementation"

/** La forme que le serveur **renvoie** — on ne modélise que ce que l'écran lit et réécrit. */
export type Goal = {
  status: GoalStatus
  source: "auto" | "user"
  goal: string
  dod: string[]
  outOfScope: string[]
  deliverable?: GoalDeliverable
  /** Résumé dérivé (`GOAL: …\nDOD: …`) : cache du serveur, jamais édité ici. */
  compressed?: string
  anchorUserID?: string
  version: number
  updatedAt: number
}

/**
 * Les champs que l'utilisateur édite réellement dans le modal.
 *
 * `deliverable` n'en fait **pas** partie (demande du 2026-11-07) : ce n'est pas une donnée de
 * définition d'objectif, c'est une conséquence du travail demandé. Il reste dans `Goal` et il est
 * **conservé** à l'écriture — le retirer de l'édition ne doit pas effacer ce que le serveur porte déjà.
 */
export type GoalDraft = {
  goal: string
  dod: string[]
  outOfScope: string[]
}

/**
 * Construit l'objet **complet** à envoyer, à partir de l'état courant et du brouillon.
 *
 * Trois décisions, et leurs raisons :
 *  - `status: "edited"` et `source: "user"` : une édition humaine n'est pas une détection automatique,
 *    et le serveur s'en sert pour distinguer un contrat repris d'un contrat deviné ;
 *  - `version` incrémentée : c'est le compteur de révision du serveur, le laisser en place ferait
 *    passer une écriture pour un état inchangé ;
 *  - `compressed` **effacé** : ce résumé est dérivé de `goal` et `dod`. Le conserver alors qu'ils
 *    changent ferait lire à l'agent un objectif qui n'existe plus.
 */
export function nextGoal(base: Goal | null, draft: GoalDraft): Goal {
  const goal = draft.goal.trim()
  const dod = draft.dod.map((entry) => entry.trim()).filter((entry) => entry.length > 0)
  const outOfScope = draft.outOfScope.map((entry) => entry.trim()).filter((entry) => entry.length > 0)

  return {
    status: "edited",
    source: "user",
    goal,
    dod,
    outOfScope,
    // Conservé tel quel : le modal ne l'édite plus, mais l'écriture ne doit pas l'effacer.
    deliverable: base?.deliverable,
    anchorUserID: base?.anchorUserID,
    version: (base?.version ?? 0) + 1,
    updatedAt: Date.now(),
    // `compressed` volontairement absent : voir l'en-tête.
  }
}

/** Un brouillon à partir de l'état lu — un champ vide reste vide, il ne devient pas `undefined`. */
export function draftFrom(base: Goal | null): GoalDraft {
  return {
    goal: base?.goal ?? "",
    dod: base?.dod ?? [],
    outOfScope: base?.outOfScope ?? [],
  }
}

/**
 * Le brouillon est-il enregistrable ? Un objectif vide ne définit rien : l'accepter écraserait un
 * contrat existant par du néant. Le serveur l'accepte techniquement (`goal: Schema.String`), donc le
 * refus est ici — c'est le seul endroit qui sait ce qu'est un goal vide.
 */
export function canSave(draft: GoalDraft): boolean {
  return draft.goal.trim().length > 0
}
