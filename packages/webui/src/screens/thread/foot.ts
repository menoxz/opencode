import type { StreamTokens } from "../../domain/stream"

/**
 * Le **pied d'un tour** : ce qui ne s'affiche qu'une fois le tour terminé (demande du 2026-11-11).
 *
 * Trois informations, et une seule raison de les mettre ensemble : elles décrivent un tour **fini**.
 * Pendant l'écoulement, un débit se lirait comme une mesure alors qu'il est en train de se calculer, et
 * une heure de fin n'existerait pas encore. Le rendu les cache tant que le tour travaille.
 *
 * Le débit compte les jetons **produits** (sortie + raisonnement) sur la durée réelle du tour : c'est
 * une moyenne, et c'est la seule mesure honnête d'un tour qui alterne appels d'outils et rédaction.
 * Aucun débit n'est inventé quand le serveur n'a pas daté la fin, n'a pas compté les jetons, ou quand le
 * tour a duré moins d'une seconde — un quotient sur 400 ms ne mesurerait que le bruit de la mesure.
 *
 * Extrait de `model.ts` le 2026-11-11 : ce fichier tenait le plafond de 250 lignes d'ADR-014, et une
 * fonction de mise en forme n'a pas à grossir la copie de l'écran.
 */
export function turnFoot(turn: { tokens?: StreamTokens; durationMs?: number; at: number }): {
  /** Le débit, déjà mis en forme (`1.6 tok/s`), absent si la mesure manque. */
  rate?: string
  /** L'heure de création au format local (`HH:MM`), absente si le serveur ne l'a pas donnée. */
  hour?: string
} {
  const produced = turn.tokens ? turn.tokens.output + turn.tokens.reasoning : 0
  const rate =
    produced > 0 && turn.durationMs !== undefined && turn.durationMs >= 1000
      ? `${((produced * 1000) / turn.durationMs).toFixed(1)} tok/s`
      : undefined

  const hour =
    turn.at > 0 && Number.isFinite(turn.at)
      ? new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" }).format(new Date(turn.at))
      : undefined

  return { rate, hour }
}
