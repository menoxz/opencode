import { clampPosition, type MapPosition, type MapPositions } from "./map-layout"

/**
 * Les positions du canevas, **par session** (`D-0034`, `AC-2`).
 *
 * Même forme que la largeur du fil (`width.ts`) : clé littérale, lecture validée, `undefined` qui
 * supprime la clé, erreurs de stockage avalées. Un stockage refusé (mode privé, quota) ne doit pas
 * empêcher la carte de s'ouvrir — elle retombe alors sur son placement calculé.
 *
 * La clé porte l'identifiant de session : deux fils ont deux canevas. Une position rangée sous une
 * session n'est jamais relue par une autre, donc un sommet homonyme ne saute pas d'une carte à
 * l'autre.
 */
const PREFIX = "webui:map-positions:"

export function positionsKey(sessionId: string): string {
  return PREFIX + sessionId
}

const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value)

function parse(raw: string | null): MapPositions | undefined {
  if (!raw) return undefined
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== "object") return undefined
    const positions: MapPositions = {}
    for (const [id, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (!value || typeof value !== "object") continue
      const entry = value as { x?: unknown; y?: unknown }
      if (!finite(entry.x) || !finite(entry.y)) continue
      positions[id] = { x: entry.x, y: entry.y }
    }
    return Object.keys(positions).length > 0 ? positions : undefined
  } catch {
    return undefined
  }
}

export function loadPositions(sessionId: string): MapPositions | undefined {
  try {
    return parse(window.localStorage.getItem(positionsKey(sessionId)))
  } catch {
    return undefined
  }
}

export function savePositions(sessionId: string, positions: MapPositions): void {
  try {
    const key = positionsKey(sessionId)
    if (Object.keys(positions).length === 0) {
      window.localStorage.removeItem(key)
      return
    }
    window.localStorage.setItem(key, JSON.stringify(positions))
  } catch {
    // Un placement qui ne se retient pas vaut mieux qu'une carte qui ne s'ouvre pas.
  }
}

export function clearPositions(sessionId: string): void {
  try {
    window.localStorage.removeItem(positionsKey(sessionId))
  } catch {
    // Idem : rien à faire, le placement calculé suffit.
  }
}

/** Un placement absurde (négatif, démesuré) est ramené dans l'aire ; un id inconnu est ignoré. */
const LIMIT = 100_000

/**
 * Superpose les positions rangées au placement calculé.
 *
 * Le parcours se fait sur `known` : un identifiant qui n'existe plus (session terminée, source qui
 * n'est plus lue) ne ressuscite donc pas un nœud fantôme. Les positions stockées ne sont **pas**
 * bornées à l'étendue initiale — le canevas grandit avec les glissements — seulement à l'aire
 * physique : jamais négative, jamais au-delà d'un plafond qui trahirait une valeur abîmée.
 */
export function mergePositions(stored: MapPositions | undefined, known: MapPositions): MapPositions {
  if (!stored) return { ...known }
  const limit = { width: LIMIT, height: LIMIT }
  const merged: MapPositions = {}
  for (const [id, position] of Object.entries(known)) {
    const saved = stored[id]
    merged[id] = saved ? clampPosition(saved, { width: 0, height: 0 }, limit) : position
  }
  return merged
}

/** Ce qu'un glissement écrit : la position absolue visée, ramenée dans l'aire de la carte. */
export function commitPosition(
  stored: MapPositions,
  id: string,
  position: MapPosition,
  box: { width: number; height: number },
  size: { width: number; height: number },
): MapPositions {
  return { ...stored, [id]: clampPosition(position, box, size) }
}
