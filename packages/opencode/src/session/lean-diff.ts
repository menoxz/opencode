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
