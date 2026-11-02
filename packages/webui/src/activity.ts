/**
 * L'état d'une session, **par session** (ADR-012).
 *
 * Ce qui existait avant ce module : un booléen unique, mis à jour pour la seule session ouverte
 * (`app.tsx` — `if (properties.sessionID === active()) setWorking(…)`). Le rail ne pouvait donc rien
 * dire, alors que `GET /session/status` rend **déjà** l'état de toutes les sessions en un appel : la
 * donnée arrivait, neuf dixièmes étaient jetés.
 *
 * Deux sources, deux rôles :
 *   - le serveur dit `idle` / `busy` / `retry` (`session/status.ts:5–27`) ;
 *   - l'interface **dérive** `blocked` : une session qui attend une permission ou une réponse n'est
 *     pas au repos, elle est arrêtée **à cause de l'utilisateur**. Le dériver plutôt que le demander
 *     ne coûte rien (les deux listes sont déjà tenues) et ne peut pas contredire la carte affichée.
 *
 * Le vocabulaire est **fermé** : un cinquième état est une décision de conception, pas un détail de
 * rendu. C'est la même règle que le contrat de valeurs (ADR-011).
 */

export type SessionActivity = "idle" | "busy" | "retry" | "blocked"

/** Ce que le serveur peut dire. `blocked` ne vient jamais de lui. */
export type ServerActivity = Exclude<SessionActivity, "blocked">

/** L'état d'une session d'après son `status.type`. Toute valeur inconnue retombe sur `idle`. */
export function serverActivity(type: unknown): ServerActivity {
  if (type === "busy") return "busy"
  if (type === "retry") return "retry"
  return "idle"
}

/**
 * La carte complète, lue depuis `GET /session/status`.
 *
 * La réponse est `{ [sessionID]: { type } }`. Une entrée illisible est **ignorée** plutôt que
 * traduite en `idle` : inventer un repos pour une session dont la ligne est mal formée ferait
 * disparaître un travail en cours, ce qui est pire que ne rien dire.
 */
export function activitiesFromStatus(payload: unknown): Record<string, ServerActivity> {
  const activities: Record<string, ServerActivity> = {}
  if (!payload || typeof payload !== "object") return activities
  for (const [sessionID, value] of Object.entries(payload as Record<string, unknown>)) {
    if (!sessionID || !value || typeof value !== "object") continue
    const type = (value as { type?: unknown }).type
    if (type !== "idle" && type !== "busy" && type !== "retry") continue
    activities[sessionID] = serverActivity(type)
  }
  return activities
}

/**
 * Applique un `session.status` (ou un `session.idle`, qui vaut `idle`).
 *
 * Fonction **pure** : elle rend une nouvelle carte, ou la même si rien ne change. Comparer les
 * références suffit alors à éviter un rendu inutile — sur un tour de travail le serveur émet des
 * dizaines d'événements, et seule la transition compte.
 */
export function applyStatus(
  current: Record<string, ServerActivity>,
  sessionID: string | undefined,
  type: unknown,
): Record<string, ServerActivity> {
  if (!sessionID) return current
  const next = serverActivity(type)
  if (current[sessionID] === next) return current
  return { ...current, [sessionID]: next }
}

/**
 * Les sessions qui **attendent une décision** de l'utilisateur.
 *
 * Une même session peut porter plusieurs demandes ; l'ensemble les dédoublonne. Rien n'est retiré
 * ici : c'est la disparition de la demande des listes (au `permission.replied`) qui libère la
 * session. Un état calculé sur l'absence ne peut donc pas rester en arrière.
 */
export function blockedSessions(
  permissions: readonly { sessionID: string }[],
  questions: readonly { sessionID: string }[],
): Set<string> {
  const blocked = new Set<string>()
  for (const request of permissions) if (request?.sessionID) blocked.add(request.sessionID)
  for (const request of questions) if (request?.sessionID) blocked.add(request.sessionID)
  return blocked
}

/**
 * L'état affichable d'une session.
 *
 * `blocked` **prime** sur ce que dit le serveur : un agent qui attend une permission est encore
 * `busy` côté serveur — il n'a pas fini, il est arrêté. Afficher `busy` dans ce cas cacherait
 * précisément le seul état qui demande une action.
 */
export function activityOf(
  base: Record<string, ServerActivity>,
  blocked: ReadonlySet<string>,
  sessionID: string | undefined,
): SessionActivity {
  if (!sessionID) return "idle"
  if (blocked.has(sessionID)) return "blocked"
  return base[sessionID] ?? "idle"
}

/** L'agent travaille-t-il ? `retry` en fait partie : il réessaie, il n'est pas au repos. */
export function isRunning(activity: SessionActivity): boolean {
  return activity === "busy" || activity === "retry"
}

/** La session mérite-t-elle une marque dans le rail ? Tout sauf le repos. */
export function isActive(activity: SessionActivity): boolean {
  return activity !== "idle"
}

/** Ce que la ligne de session écrit à la place de l'heure quand elle travaille. */
export function activityLabel(activity: SessionActivity): string | undefined {
  if (activity === "busy") return "working"
  if (activity === "retry") return "retrying"
  if (activity === "blocked") return "waiting for you"
  return undefined
}
