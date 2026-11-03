import { Show } from "solid-js"
import { Button } from "../../../ui/button"
import { Icon } from "../../../ui/icons"

/**
 * `ArchiveHead` — la tête de l'écran : où l'on est, ce qu'on possède, et le retour.
 *
 * Le retour est ici et pas dans le `header` de la coquille : l'écran est une adresse, la plupart des
 * gens y arrivent par le pied du rail, et un écran sans porte de sortie visible oblige à connaître le
 * bouton « retour » du navigateur. C'est exactement ce qu'une navigation ne doit pas exiger.
 */
export function ArchiveHead(props: {
  summary: string
  onBack: () => void
  /** Absent quand il n'y a qu'un dossier : « tout restaurer » sur un seul élément est un doublon. */
  onRestoreAll?: () => void
}) {
  return (
    <div class="archived-head">
      <div class="archived-nav">
        <Button variant="quiet" icon={<Icon name="back" size={16} />} onClick={() => props.onBack()}>
          Back to sessions
        </Button>
      </div>

      <div class="archived-title-row">
        <h1 class="archived-title">Archived</h1>
        <Show when={props.onRestoreAll}>
          <Button variant="quiet" onClick={() => props.onRestoreAll?.()}>
            Restore all
          </Button>
        </Show>
      </div>

      <p class="archived-summary">{props.summary}</p>
    </div>
  )
}
