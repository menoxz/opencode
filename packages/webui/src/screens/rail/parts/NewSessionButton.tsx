import { Icon } from "../../../ui/icons"

/**
 * `NewSessionButton` — l'action principale de la sidebar, en zone B, toujours au même endroit.
 *
 * Sa **forme** vient de la référence : une surface sombre, un cran de ton au-dessus du rail, avec un
 * filet qui la détache — pas un aplat clair. Un bouton blanc dans une colonne sombre prend toute la
 * lumière de l'écran pour une action qu'on fait rarement, et écrase les projets qu'il surplombe.
 *
 * Elle reste le seul contrôle plein du rail : c'est ce qui en fait l'action principale.
 */
export function NewSessionButton(props: { onClick?: () => void; disabled?: boolean }) {
  return (
    <button class="rail-new" disabled={props.disabled} onClick={() => props.onClick?.()}>
      <Icon name="plus" />
      New session
    </button>
  )
}
