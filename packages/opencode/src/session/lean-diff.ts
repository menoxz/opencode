/**
 * Un diff attaché à un message n'a besoin que de ses statistiques.
 *
 * Mesuré le 2026-11-16 sur la base réelle (`~/.local/share/opencodev2/opencode.db`, 4,9 Go) :
 * 4 249 messages utilisateur portent `summary.diffs` pour 1 360 Mo, dont 14,6 Mo dans une seule
 * session (jusqu'à 6,0 Mo de patch texte dans un message). Ces patches partaient à chaque ouverture
 * de session : 20 712 671 octets servis par l'API v1, soit 142 s quand le serveur était chargé
 * contre 0,6 s quand il ne l'était pas. Le patch complet reste disponible côté session
 * (`session_diff` dans le Storage, écrit par `SessionSummary.summarize`), c'est lui que lit le
 * visualiseur de diff ; le message n'a besoin que du fichier et des compteurs pour l'affichage
 * (`DiffChanges`, `TimelineRow.DiffSummary`).
 */
export type LeanFileDiff = {
  file?: string
  additions: number
  deletions: number
  status?: "added" | "deleted" | "modified"
}

/** Retire `patch` en conservant fichier, additions, suppressions et statut. */
export function leanDiffs<T extends LeanFileDiff & { patch?: string }>(
  diffs: T[] | undefined,
): LeanFileDiff[] | undefined {
  if (!diffs?.length) return diffs
  return diffs.map(({ file, additions, deletions, status }) => ({ file, additions, deletions, status }))
}

export type LeanPatchFileDiff = LeanFileDiff & { patch?: string; truncated?: boolean }

/**
 * Plafonne le diff attaché à un message **avant persistance**.
 *
 * Utilisé sur le chemin d'écriture (`Session.updateMessage`) : `summarize` écrit déjà la forme
 * légère, mais rien n'empêchait un autre appelant de persister le patch complet — mesuré le
 * 2026-11-19, 1 361 Mo de `message.data.summary` avec jusqu'à 34,8 Mo dans une seule ligne.
 * Rend `summary` inchangé (même référence) quand il est déjà léger, pour que réécrire un message
 * ne coûte rien.
 */
export function leanSummary<T extends { diffs?: LeanPatchFileDiff[] }>(summary: T | undefined): T | undefined {
  if (!summary?.diffs?.length) return summary
  if (!summary.diffs.some((item) => typeof item.patch === "string")) return summary
  return {
    ...summary,
    diffs: summary.diffs.map(({ file, additions, deletions, status }) => ({ file, additions, deletions, status })),
  } as T
}

/**
 * Un diff de SESSION complet n'a pas besoin de partir en entier : le visualiseur lit le patch pour
 * l'afficher, mais 753 fichiers × patch complet = 34 Mo mesurés le 2026-11-17, servis à chaque
 * ouverture de session. La TUI les parse et gonfle (process à 1,5 Go) jusqu'à vider l'écran.
 * On plafonne donc le patch par fichier et au total, en coupant sur une frontière de ligne, et on
 * marque `truncated` ; `full: true` reste disponible pour un export explicite.
 */
export function leanSessionDiffs<T extends LeanPatchFileDiff>(
  diffs: T[] | undefined,
  options: { fileBudget?: number; totalBudget?: number } = {},
): LeanPatchFileDiff[] | undefined {
  if (!diffs?.length) return diffs
  const fileBudget = options.fileBudget ?? 8_000
  const totalBudget = options.totalBudget ?? 512_000
  let used = 0
  return diffs.map(({ file, additions, deletions, status, patch }) => {
    const base = { file, additions, deletions, status }
    if (!patch) return base
    const room = Math.max(0, Math.min(fileBudget, totalBudget - used))
    if (room <= 0) return { ...base, truncated: true }
    if (patch.length <= room) {
      used += patch.length
      return { ...base, patch }
    }
    const cut = patch.lastIndexOf("\n", room)
    const kept = cut > 0 ? patch.slice(0, cut) : patch.slice(0, room)
    const omitted = patch.length - kept.length
    // Le marqueur est visible dans le visualiseur ; `truncated` accompagne la donnée pour un
    // consommateur qui voudrait recharger en `full`.
    const marker = `\n... [diff tronqué : ${omitted} octets omis, relancer avec full=true pour le diff intégral]`
    used += kept.length + marker.length
    return { ...base, patch: kept + marker, truncated: true }
  })
}
