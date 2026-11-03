import { Icon } from "../../../ui/icons"
import { threadCopy } from "../model"

/**
 * `ThreadHead` — où l'on est, et les deux gestes de l'écran : revenir, recharger.
 *
 * Le titre vient du rail (la liste des sessions le connaît déjà) : le fil ne refait pas une requête
 * pour un libellé, et un fait ne s'affiche donc qu'à un seul endroit.
 */
export function ThreadHead(props: { title?: string; onBack: () => void; onRefresh: () => void }) {
  const copy = threadCopy()

  return (
    <header class="thread-head">
      <button class="thread-icon" title={copy.back} aria-label={copy.back} onClick={() => props.onBack()}>
        <Icon name="back" />
      </button>
      <h1 class="thread-title" title={props.title}>
        {props.title ?? "Session"}
      </h1>
      <button class="thread-icon" title={copy.refresh} aria-label={copy.refresh} onClick={() => props.onRefresh()}>
        <Icon name="refresh" />
      </button>
    </header>
  )
}
