import { For, Show, createMemo, createSignal } from "solid-js"
import { Icon } from "../../../ui/icons"
import { usePopover } from "../../../ui/popover"

/**
 * `WorkspacePicker` — la pastille qui dit **dans quel dossier** la demande part, et permet d'en changer.
 *
 * Elle est au-dessus du champ, à gauche, comme le nom du dossier dans un terminal : c'est le contexte de
 * tout ce qui suit. Le changement ne modifie pas un réglage caché — il change la portée du rail et le
 * dossier de travail des commandes, donc la liste est celle des espaces de travail connus (les dossiers
 * du serveur et ceux ajoutés à la main).
 *
 * Un `@` insère un chemin dans le texte ; cette pastille-ci **déplace** le contexte. Deux gestes voisins,
 * deux effets différents : les mélanger ferait envoyer une demande au mauvais dossier sans qu'on l'ait vu.
 */
export function WorkspacePicker(props: {
  current?: string
  options: Array<{ name: string; path: string }>
  onPick: (path: string | undefined) => void
  /** Ouvre le parcours pour ajouter un dossier aux espaces de travail. */
  onAdd?: () => void
}) {
  const { open, setOpen, ref: popoverRef } = usePopover()
  const [query, setQuery] = createSignal("")

  const filtered = createMemo(() => {
    const needle = query().trim().toLowerCase()
    if (needle.length === 0) return props.options
    return props.options.filter(
      (entry) => entry.name.toLowerCase().includes(needle) || entry.path.toLowerCase().includes(needle),
    )
  })

  const label = () => {
    const current = props.current
    if (!current) return "No workspace"
    return props.options.find((entry) => entry.path === current)?.name ?? current.split(/[\\/]/).filter(Boolean).pop() ?? current
  }

  return (
    <div class="start-picker" ref={popoverRef}>
      <button
        class="start-workspace"
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open() ? "true" : "false"}
        onClick={() => setOpen((current) => !current)}
      >
        <Icon name="folder" size={14} />
        <span>{label()}</span>
        <Icon name="caret" size={12} />
      </button>

      <Show when={open()}>
        <div class="start-menu" role="dialog" aria-label="Choose a workspace">
          <input
            class="start-search"
            type="search"
            placeholder="Search workspaces"
            aria-label="Search workspaces"
            value={query()}
            onInput={(event) => setQuery(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") setOpen(false)
            }}
          />
          <ul class="start-list" role="listbox" aria-label="Workspaces">
            <For each={filtered()}>
              {(entry) => (
                <li>
                  <button
                    class="start-option"
                    classList={{ "is-picked": props.current === entry.path }}
                    type="button"
                    role="option"
                    aria-selected={props.current === entry.path ? "true" : "false"}
                    onClick={() => {
                      props.onPick(entry.path)
                      setOpen(false)
                      setQuery("")
                    }}
                  >
                    <span class="start-option-name">{entry.name}</span>
                    <span class="start-option-detail">{entry.path}</span>
                  </button>
                </li>
              )}
            </For>
            <li>
              <button
                class="start-option"
                type="button"
                role="option"
                aria-selected="false"
                onClick={() => {
                  props.onAdd?.()
                  setOpen(false)
                }}
              >
                <span class="start-option-name">Add a folder…</span>
                <span class="start-option-detail">opens the folder browser</span>
              </button>
            </li>
          </ul>
        </div>
      </Show>
    </div>
  )
}
