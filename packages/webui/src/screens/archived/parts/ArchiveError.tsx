import { Button } from "../../../ui/button"
import { Icon } from "../../../ui/icons"

/**
 * La lecture de l'archive a échoué. Le message est celui de la panne, en clair, et la reprise est un
 * geste : une erreur qu'on ne peut pas rejouer oblige à recharger la page, ce qui perd la navigation.
 * `role="alert"` parce que c'est un changement d'état, pas une décoration.
 */
export function ArchiveError(props: { message: string; onRetry: () => void }) {
  return (
    <div class="archived-empty">
      <p class="archived-error" role="alert">
        {props.message}
      </p>
      <Button variant="quiet" icon={<Icon name="refresh" size={16} />} onClick={() => props.onRetry()}>
        Try again
      </Button>
    </div>
  )
}
