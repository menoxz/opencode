/**
 * L'archive se lit : trois lignes grises tiennent la place des cartes. Rien ne pulse — une animation
 * liée à rien est du bruit (ADR-013 §1) — et l'état est annoncé aux lecteurs d'écran, parce qu'une
 * zone vide sans `aria-busy` se lit comme une archive vide.
 */
export function ArchiveLoading() {
  return (
    <div class="archived-rows" aria-busy="true" aria-label="Loading the archive">
      <div class="archived-skeleton" />
      <div class="archived-skeleton" />
      <div class="archived-skeleton" />
    </div>
  )
}
