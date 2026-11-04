import { For, Show, createSignal } from "solid-js"
import { Button } from "../ui/button"
import { Icon } from "../ui/icons"
import { Tooltip } from "../ui/Tooltip"
import { formatSpan, sessionsLabel, type ArchiveRow } from "../domain/archived"

/**
 * `ArchiveEntry` — un dossier archivé, dans la feuille. Rend un `<li>` : la feuille le place dans une
 * liste, et une liste de cartes sans `li` n'existe pas pour un lecteur d'écran.
 *
 * Les trois capacités que l'archivage réclame dans ce harnais, et pourquoi elles sont là :
 *
 * 1. **Restaurer** — le geste d'annulation. Il ne demande pas de confirmation : il défait un geste, et
 *    l'annulation d'un geste n'a jamais eu à se justifier.
 * 2. **Purger ses sessions** — un dossier archivé occupe encore le serveur : `DELETE /session/{id}`
 *    pour chacune. C'est **irréversible**, donc en deux temps, avec le nombre exact dans le libellé du
 *    second temps. Un « Delete » qui ne dit pas combien d'objets il emporte n'est pas une confirmation,
 *    c'est une invitation.
 * 3. **Ouvrir une session sans restaurer le dossier** — l'archive n'est pas une boîte noire : on peut
 *    relire une conversation d'un dossier rangé sans le remettre au premier plan. C'est la différence
 *    entre ranger et oublier.
 *
 * Une clé qui ne résout plus n'a **rien** à restaurer ni à purger : elle ne montre que « Forget », qui
 * retire la référence morte du stockage. Cacher cette ligne-là rendrait l'archive menteuse.
 */
export function ArchiveEntry(props: {
  row: ArchiveRow
  now: number
  onRestore: (key: string) => void
  onOpenSession: (id: string) => void
  /** Supprime définitivement les sessions du dossier — irréversible, confirmé en deux temps. */
  onDestroy: (key: string, ids: string[]) => Promise<void>
}) {
  const [open, setOpen] = createSignal(false)
  const [arming, setArming] = createSignal(false)
  const [running, setRunning] = createSignal(false)

  const ids = () => props.row.sessions.map((session) => session.id)

  const facts = () => {
    const count = sessionsLabel(props.row.sessions.length)
    return props.row.lastActivity === undefined ? count : `${count} · ${formatSpan(props.now, props.row.lastActivity)}`
  }

  const destroy = async () => {
    if (!arming()) {
      setArming(true)
      return
    }
    setArming(false)
    setRunning(true)
    try {
      await props.onDestroy(props.row.key, ids())
    } finally {
      setRunning(false)
    }
  }

  return (
    <li class="archived-entry" classList={{ "is-missing": props.row.missing }}>
      <div class="archived-entry-head">
        <div class="archived-entry-id">
          <h3 class="archived-entry-name">
            <Icon name="folder" size={16} />
            <span>{props.row.name}</span>
          </h3>
          <Tooltip label={props.row.path} side="bottom">
            <p class="archived-entry-path">{props.row.path}</p>
          </Tooltip>
        </div>

        <div class="archived-entry-actions">
          <Show
            when={!props.row.missing}
            fallback={
              <Button variant="quiet" onClick={() => props.onRestore(props.row.key)}>
                Forget
              </Button>
            }
          >
            <Button variant="quiet" icon={<Icon name="restore" size={16} />} onClick={() => props.onRestore(props.row.key)}>
              Restore
            </Button>
            <Show when={props.row.sessions.length > 0}>
              <button
                class="archived-destroy"
                classList={{ "is-armed": arming() }}
                type="button"
                disabled={running()}
                aria-label={
                  arming()
                    ? `Confirm deleting ${sessionsLabel(props.row.sessions.length)} of ${props.row.name}`
                    : `Delete ${sessionsLabel(props.row.sessions.length)} of ${props.row.name}`
                }
                onClick={() => void destroy()}
              >
                <Icon name="trash" size={16} />
                <span>
                  {running()
                    ? "Deleting…"
                    : arming()
                      ? `Delete ${sessionsLabel(props.row.sessions.length)}?`
                      : "Delete sessions"}
                </span>
              </button>
            </Show>
          </Show>
        </div>
      </div>

      <div class="archived-entry-facts">
        <span class="archived-facts-text">{props.row.missing ? "No such folder on the server" : facts()}</span>
        <Show when={props.row.sessions.length > 0}>
          <button
            class="archived-disclose"
            type="button"
            aria-expanded={open() ? "true" : "false"}
            onClick={() => setOpen((value) => !value)}
          >
            {open() ? "Hide sessions" : "Show sessions"}
          </button>
        </Show>
        <Show when={arming()}>
          <span class="archived-warn" role="alert">
            Permanent — the sessions are deleted from the server.
          </span>
        </Show>
      </div>

      <Show when={open()}>
        <ul class="archived-sessions">
          <For each={props.row.sessions}>
            {(session) => (
              <li>
                <button class="archived-session" type="button" onClick={() => props.onOpenSession(session.id)}>
                  <span class="archived-session-title">{session.title}</span>
                  <span class="archived-session-age">{formatSpan(props.now, session.updatedAt)}</span>
                </button>
              </li>
            )}
          </For>
        </ul>
      </Show>
    </li>
  )
}
