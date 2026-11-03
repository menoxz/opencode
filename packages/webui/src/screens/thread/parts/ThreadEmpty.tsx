import { threadCopy } from "../model"

/**
 * `ThreadEmpty` — une session ouverte mais encore vide.
 *
 * Il existe parce qu'une session neuve est le cas **normal**, pas une erreur : sans lui, cliquer
 * « New session » mène à une zone blanche et on ne sait pas si l'application a répondu.
 */
export function ThreadEmpty() {
  const copy = threadCopy()

  return (
    <div class="thread-empty">
      <h2 class="thread-empty-title">{copy.emptyTitle}</h2>
      <p class="thread-empty-body">{copy.emptyBody}</p>
    </div>
  )
}
