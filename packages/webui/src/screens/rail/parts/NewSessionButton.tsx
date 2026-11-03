/**
 * `NewSessionButton` — l'action principale de la sidebar, en zone B, en haut, toujours au même endroit.
 *
 * C'est le seul `primary` du rail : la règle « un seul accent par zone » du contrat des composants.
 * Aucun autre bouton de la sidebar n'a de fond plein.
 */
export function NewSessionButton(props: { onClick?: () => void; disabled?: boolean }) {
  return (
    <button class="rail-new" disabled={props.disabled} onClick={() => props.onClick?.()}>
      New session
    </button>
  )
}
