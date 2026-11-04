import { For, Show } from "solid-js"
import { Icon } from "../../../ui/icons"
import { usePopover } from "../../../ui/popover"

/**
 * `ScopeMenu` — **où la prochaine session démarre**, choisi dans une liste de dossiers.
 *
 * Il remplace le bloc précédent, qui affichait le chemin en clair avec une croix (2026-11-04). Ce champ
 * disait le chemin mais ne proposait rien : il fallait passer par le parcours pour changer de dossier, et
 * un chemin de 40 caractères dans une colonne de 280 px n'est pas une information, c'est un débordement.
 *
 * Trois décisions :
 *  - **Une liste, pas un chemin.** Les dossiers offerts sont ceux du rail — la même source, donc aucun
 *    risque de proposer un dossier qui n'existe pas à l'écran.
 *  - **« Server default » est une entrée, pas une absence.** Sans choix, la session démarre dans le
 *    dossier de travail du serveur : le dire vaut mieux que laisser la pastille muette.
 *  - **La portée ne filtre plus le rail.** Ce sélecteur ne change que le point de départ ; la navigation
 *    continue de montrer tous les dossiers et toutes leurs sessions (défaut mesuré : le rail se vidait).
 */
export function ScopeMenu(props: {
  scope?: string
  folders: Array<{ name: string; path: string }>
  onScope: (path: string | undefined) => void
}) {
  const { open, toggle, close, ref } = usePopover()

  const label = () => {
    const current = props.scope
    if (!current) return "Server default"
    return props.folders.find((entry) => entry.path === current)?.name ?? current.split(/[\\/]/).filter(Boolean).pop() ?? current
  }

  return (
    <div class="rail-scope" ref={ref}>
      <button
        class="rail-scope-trigger"
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open() ? "true" : "false"}
        title={props.scope ?? "New sessions start in the server folder"}
        onClick={toggle}
      >
        <Icon name="folder" size={14} />
        <span class="rail-scope-label">{label()}</span>
        <Icon name="caret" size={12} />
      </button>

      <Show when={open()}>
        <ul class="rail-scope-list" role="listbox" aria-label="Where new sessions start">
          <li>
            <button
              class="rail-scope-option"
              classList={{ "is-picked": props.scope === undefined }}
              type="button"
              role="option"
              aria-selected={props.scope === undefined ? "true" : "false"}
              onClick={() => {
                props.onScope(undefined)
                close()
              }}
            >
              Server default
            </button>
          </li>
          <For each={props.folders}>
            {(entry) => (
              <li>
                <button
                  class="rail-scope-option"
                  classList={{ "is-picked": props.scope === entry.path }}
                  type="button"
                  role="option"
                  aria-selected={props.scope === entry.path ? "true" : "false"}
                  title={entry.path}
                  onClick={() => {
                    props.onScope(entry.path)
                    close()
                  }}
                >
                  {entry.name}
                </button>
              </li>
            )}
          </For>
        </ul>
      </Show>
    </div>
  )
}
