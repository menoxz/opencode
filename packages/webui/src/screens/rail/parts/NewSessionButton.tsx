import { Button } from "../../../ui/button"
import { Icon } from "../../../ui/icons"

/**
 * `NewSessionButton` — l'action principale de la sidebar, en zone B, toujours au même endroit.
 *
 * Elle ne porte plus sa propre apparence : c'est `ui/Button` en variante `primary`, la même que
 * l'action de l'écran d'accueil. Deux boutons qui se ressemblent doivent être **le** même bouton,
 * sinon leurs hauteurs et leurs rayons divergent au premier ajustement.
 */
export function NewSessionButton(props: { onClick?: () => void; disabled?: boolean }) {
  return (
    <Button variant="primary" block icon={<Icon name="new-session" />} disabled={props.disabled} onClick={props.onClick}>
      New session
    </Button>
  )
}
