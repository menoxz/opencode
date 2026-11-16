/**
 * Un bloc de texte n'a besoin d'un rafraîchissement périodique que **pendant son stream**.
 *
 * La borne de 2.4.46 (re-analyser le markdown au plus toutes les 100 ms) protégeait le CPU du
 * rendu, mais le timer était créé au montage du composant et ne mourait qu'au démontage : mesuré le
 * 2026-11-16, une session de 332 blocs de texte gardait 332 `setInterval` de 100 ms vivants, soit
 * ~3 300 réveils/s pour des textes qui ne changent plus (TUI à 15 % de CPU au repos). Un bloc fini
 * (`time.end` posé) ou synthétique (aucun `time`) n'a rien à rafraîchir.
 */
export function needsStreamRefresh(part: { time?: { start?: number; end?: number } }): boolean {
  return part.time?.start !== undefined && part.time?.end === undefined
}
