/**
 * L'heure du **pied d'un tour**, au format local (`HH:MM`).
 *
 * Seule information calculée du pied depuis le 2026-11-11 : le débit en jetons par seconde a été retiré
 * à la demande de l'utilisateur (« l'information affichée n'est pas pertinente ») — une moyenne sur un
 * tour qui alterne appels d'outils et rédaction ne dit rien d'utile à la lecture du fil.
 *
 * Rend `undefined` quand le serveur n'a pas daté le message : une heure inventée se lirait comme une
 * observation.
 */
export function turnHour(at: number): string | undefined {
  if (at <= 0 || !Number.isFinite(at)) return undefined
  return new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" }).format(new Date(at))
}
