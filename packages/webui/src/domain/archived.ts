/**
 * La projection de l'archive — **pure**, partagée par la feuille et ses tests.
 *
 * Elle a quitté `screens/` le 2026-11-03 : l'archive est devenue une **feuille modale**, et
 * `screens/AGENTS.md` dit explicitement qu'une feuille modale n'est pas un écran. Le contenu qui
 * décide quoi montrer reste donc dans `domain/`, où il est testable sans DOM, et la surface
 * (`shell/ArchivedSheet.tsx`) ne fait que le rendre.
 *
 * Ce qu'elle tranche, et pourquoi :
 *  - **une entrée d'archive peut ne plus résoudre**. L'archive ne stocke qu'une clé de dossier ; si ce
 *    dossier n'a plus de session et n'a pas bougé depuis trente jours, la projection du rail ne le
 *    produit plus. La feuille ne doit pas pour autant l'oublier : elle montre la ligne en « missing »
 *    et laisse la retirer. Une liste qui perd silencieusement ses entrées est un mensonge par omission ;
 *  - **l'ordre est l'activité**, pas l'ordre d'archivage : on cherche ce qui a bougé, comme dans le
 *    rail. Les clés irrésolues passent en dernier — elles n'ont pas d'activité à comparer ;
 *  - **l'âge se dit en clair** (« 3 weeks ago »), là où le rail écrit `3w`. Sur cette surface on
 *    décide de restaurer ou de supprimer définitivement, et un `3w` se lit trop vite pour une décision
 *    irréversible.
 */

export type ArchiveSession = {
  id: string
  title: string
  updatedAt: number
  busy?: boolean
}

/**
 * Ce dont la projection a besoin d'un dossier — **structurellement**, sans importer le modèle du rail :
 * deux surfaces ne partagent pas un type, elles partagent une forme.
 */
export type ArchiveSource = {
  id: string
  name: string
  path?: string
  sessions: readonly ArchiveSession[]
}

export type ArchiveRow = {
  /** La clé de dossier archivée (`workspaceKey`) : c'est elle qu'on restaure ou qu'on oublie. */
  key: string
  name: string
  path: string
  sessions: ArchiveSession[]
  /** Horodatage de la session la plus récente, en ms. Absent si le dossier n'en a aucune. */
  lastActivity?: number
  /** Vrai si la clé ne correspond plus à aucun dossier connu : rien à restaurer, seulement à oublier. */
  missing: boolean
}

/** Le dernier segment d'une clé de dossier — un nom lisible quand le dossier a disparu. */
export function nameFromKey(key: string): string {
  const segments = key.split(/[\\/]/).filter((segment) => segment.length > 0)
  return segments[segments.length - 1] ?? key
}

/**
 * Les lignes de l'archive, dans l'ordre d'activité.
 *
 * Une clé peut apparaître **deux fois** dans le stockage si une écriture concurrente l'a ajoutée sans
 * relire : on dédoublonne ici plutôt que de parier sur l'unicité d'un tableau venu du `localStorage`.
 */
export function archiveRows(archived: readonly string[], groups: readonly ArchiveSource[]): ArchiveRow[] {
  const byKey = new Map<string, ArchiveSource>()
  for (const group of groups) byKey.set(group.id, group)

  const seen = new Set<string>()
  const rows: ArchiveRow[] = []

  for (const key of archived) {
    if (seen.has(key)) continue
    seen.add(key)

    const group = byKey.get(key)
    if (!group) {
      rows.push({ key, name: nameFromKey(key), path: key, sessions: [], missing: true })
      continue
    }

    const sessions = [...group.sessions].sort((a, b) => b.updatedAt - a.updatedAt)
    const lastActivity = sessions.reduce<number | undefined>(
      (max, session) => (max === undefined || session.updatedAt > max ? session.updatedAt : max),
      undefined,
    )
    rows.push({ key, name: group.name, path: group.path ?? "", sessions, lastActivity, missing: false })
  }

  return rows.sort((a, b) => {
    if (a.missing !== b.missing) return a.missing ? 1 : -1
    return (b.lastActivity ?? 0) - (a.lastActivity ?? 0)
  })
}

export type ArchiveTotals = { folders: number; sessions: number }

export function archiveTotals(rows: readonly ArchiveRow[]): ArchiveTotals {
  return {
    folders: rows.length,
    sessions: rows.reduce((sum, row) => sum + row.sessions.length, 0),
  }
}

export function sessionsLabel(count: number): string {
  return count === 1 ? "1 session" : `${count} sessions`
}

export function foldersLabel(count: number): string {
  return count === 1 ? "1 folder" : `${count} folders`
}

/** La ligne de synthèse : ce qu'on possède, en deux nombres comparables. */
export function archiveSummary(totals: ArchiveTotals): string {
  if (totals.folders === 0) return "Nothing archived"
  return `${foldersLabel(totals.folders)} · ${sessionsLabel(totals.sessions)}`
}

function ago(value: number, unit: string): string {
  return `${value} ${unit}${value === 1 ? "" : "s"} ago`
}

/**
 * Un âge en clair, à la granularité d'une décision : minutes, heures, jours, semaines, mois, années.
 * Au-delà d'un mois, la semaine cesse d'être lisible (« 9 weeks ago » ne se convertit pas de tête) et
 * le mois prend le relais ; au-delà d'un an, c'est l'année.
 */
export function formatSpan(now: number, at: number): string {
  const minutes = Math.max(0, Math.round((now - at) / 60_000))
  if (minutes < 1) return "just now"
  if (minutes < 60) return ago(minutes, "minute")

  const hours = Math.round(minutes / 60)
  if (hours < 24) return ago(hours, "hour")

  const days = Math.round(hours / 24)
  if (days < 7) return ago(days, "day")

  const weeks = Math.round(days / 7)
  if (weeks < 5) return ago(weeks, "week")

  const months = Math.round(days / 30)
  if (months < 12) return ago(months, "month")

  return ago(Math.round(days / 365), "year")
}
