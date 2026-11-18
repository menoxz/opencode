/**
 * Quelle session le TUI doit reprendre quand l'utilisateur n'a rien demandé de précis.
 *
 * Règle (B3 / CA5) : **une session en cours de génération gagne** ; à défaut, la plus récemment mise à
 * jour du projet courant. Le projet courant est garanti par l'appelant : il n'interroge que
 * `GET /session?directory=…&roots=true`, donc une session d'un autre dossier n'entre jamais dans le
 * choix, et une session enfant (sous-agent) non plus (`roots=true` exclut `parent_id`).
 *
 * Fonction pure : elle prend des candidats et rend un choix, sans base ni réseau, donc testable
 * (CA5 exige « deux lancements successifs reprennent la même session » : c'est un déterminisme de
 * fonction, pas de course).
 */

export interface Candidate {
  id: string
  /** `time.updated` de la session, en millisecondes. */
  updated: number
  /** Vrai si le serveur la rapporte en génération (`SessionStatus.Info.type === "busy"`). */
  busy: boolean
}

/** Met en forme une paire (session, statut) telle que les rendent les routes existantes. */
export function toCandidate(
  info: { id: string; time?: { updated?: number } },
  status?: { type?: string },
): Candidate {
  return {
    id: info.id,
    updated: typeof info.time?.updated === "number" ? info.time.updated : 0,
    busy: status?.type === "busy",
  }
}

/**
 * Le choix : en cours d'abord, la plus récente ensuite. À égalité parfaite d'horodatage (deux
 * sessions créées dans la même milliseconde), le premier de la liste gagne — et la liste arrive
 * triée par le serveur, donc le résultat reste stable d'un lancement à l'autre.
 */
export function selectActive(candidates: readonly Candidate[]): Candidate | undefined {
  if (candidates.length === 0) return undefined
  const busy = candidates.filter((candidate) => candidate.busy)
  const pool = busy.length > 0 ? busy : candidates
  return pool.reduce((best, candidate) => (candidate.updated > best.updated ? candidate : best))
}
