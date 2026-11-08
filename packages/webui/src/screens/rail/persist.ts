/**
 * L'état de la sidebar qui survit au rechargement — **pur**, testable sans DOM.
 *
 * Ce qui est retenu, et pourquoi rien d'autre :
 *  - **la portée de dossier** : un rail filtré qu'on perd au moindre rechargement oblige à refaire le
 *    parcours à chaque fois ;
 *  - **les projets ouverts** : même raison, en plus court ;
 *  - **le rail replié** : c'est un choix d'espace de travail, pas un effet de session.
 *
 * Ce qui n'est **pas** retenu : le filtre de recherche (un filtre oublié fait croire à des sessions
 * disparues — c'est le pire état possible), le focus, et la position de défilement (le navigateur la
 * gère déjà pour un conteneur stable).
 *
 * La lecture est **défensive** : un stockage corrompu, une version antérieure ou un champ du mauvais
 * type rend les valeurs par défaut. Un rail qui refuse de s'afficher parce qu'une clé est illisible
 * serait une panne fabriquée par un cache.
 */

import type { SessionRange } from "./model"

export type RailState = {
  scope?: string
  /**
   * La fenêtre temporelle choisie pour les sessions — retenue, contrairement au filtre de recherche :
   * c'est un choix de lecture stable (« je travaille sur ce mois »), pas une requête ponctuelle. Une
   * fenêtre oubliée à chaque rechargement obligerait à la reposer sans cesse.
   */
  range: SessionRange
  /** Projets ouverts par un geste explicite. */
  open: string[]
  /** Projets repliés par un geste explicite : prioritaire sur la règle « l'actif est ouvert ». */
  closed: string[]
  /**
   * Dossiers **archivés** : retirés du rail, jamais du serveur. On garde la clé du dossier
   * (`workspaceKey`, donc insensible à la casse et au séparateur) et non son nom : deux dossiers
   * peuvent porter le même dernier segment, et un renommage de dossier ne doit pas ressusciter une
   * archive. Restaurable depuis les réglages — c'est ce qui distingue l'archivage d'une suppression.
   */
  archived: string[]
  /**
   * Dossiers **ajoutés à la main** par le geste « + » de l'en-tête du rail. Le serveur n'expose aucune
   * route de création de projet, donc un dossier sans session n'existe nulle part : il n'apparaît que
   * s'il est tenu ici.
   */
  added: string[]
  hidden: boolean
}

export const RAIL_STORAGE_KEY = "opencodev2.rail.v1"

export function defaultRailState(): RailState {
  return { scope: undefined, range: "all", open: [], closed: [], archived: [], hidden: false, added: [] }
}

/** Lit une chaîne de stockage. Ne jette jamais. */
export function parseRailState(raw: string | null | undefined): RailState {
  const base = defaultRailState()
  if (!raw) return base

  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    return base
  }
  if (typeof value !== "object" || value === null) return base

  const record = value as Record<string, unknown>
  const scope = typeof record.scope === "string" && record.scope.trim().length > 0 ? record.scope : undefined
  const open = Array.isArray(record.open)
    ? record.open.filter((entry): entry is string => typeof entry === "string" && entry.length > 0).slice(0, 100)
    : []
  const closed = Array.isArray(record.closed)
    ? record.closed.filter((entry): entry is string => typeof entry === "string" && entry.length > 0).slice(0, 100)
    : []
  const hidden = record.hidden === true
  const archived = Array.isArray(record.archived)
    ? record.archived.filter((entry): entry is string => typeof entry === "string" && entry.length > 0).slice(0, 200)
    : []

  const added = Array.isArray(record.added)
    ? record.added.filter((entry): entry is string => typeof entry === "string" && entry.length > 0).slice(0, 50)
    : []

  const range = isSessionRange(record.range) ? record.range : "all"

  return { scope, range, open, closed, archived, hidden, added }
}

/** Une valeur de fenêtre inconnue (version antérieure, stockage bricolé) retombe sur « tout ». */
function isSessionRange(value: unknown): value is SessionRange {
  return value === "all" || value === "week" || value === "fortnight" || value === "month"
}

export function serializeRailState(state: RailState): string {
  return JSON.stringify({ scope: state.scope, range: state.range, open: state.open, closed: state.closed, archived: state.archived, hidden: state.hidden, added: state.added })
}

/** Lecture du stockage local, tolérante à son absence (jsdom, navigation privée). */
export function readRailState(): RailState {
  try {
    return parseRailState(globalThis.localStorage?.getItem(RAIL_STORAGE_KEY))
  } catch {
    return defaultRailState()
  }
}

export function writeRailState(state: RailState): void {
  try {
    globalThis.localStorage?.setItem(RAIL_STORAGE_KEY, serializeRailState(state))
  } catch {
    // Un stockage plein ou refusé ne doit pas empêcher de travailler : on perd la persistance, pas
    // la sidebar.
  }
}

/**
 * Écrit **un** champ sans écraser les autres.
 *
 * Nécessaire parce que deux propriétaires écrivent la même clé : le rail possède les projets ouverts,
 * la coque possède la portée et le repli. Une écriture complète depuis l'un effacerait le champ de
 * l'autre — le défaut classique d'un état partagé entre deux fichiers.
 */
export function patchRailState(patch: Partial<RailState>): void {
  writeRailState({ ...readRailState(), ...patch })
}
