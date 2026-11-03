import { Show } from "solid-js"
import { Icon } from "../../../ui/icons"

/**
 * `WorkspaceHeader` — l'en-tête de la zone de navigation : titre, recherche, et trois commandes.
 *
 * Décision 4-A : la recherche est **intégrée** et filtre au vol. Contrainte mesurée : à 280 px, un
 * titre et un champ ne tiennent pas sur la même ligne — quand la recherche est ouverte, elle prend la
 * place du titre. C'est un basculement d'état, pas un empilement.
 *
 * Les commandes sont des icônes (référence DSH), avec un `title` et un `aria-label` : un pictogramme
 * seul n'est pas une étiquette, et il doit rester lisible au lecteur d'écran comme à la souris.
 */
export function WorkspaceHeader(props: {
  query: string
  searching: boolean
  onQuery: (value: string) => void
  onToggleSearch: () => void
  onNewProject?: () => void
  onCollapseAll?: () => void
}) {
  return (
    <div class="rail-nav-head">
      <Show
        when={props.searching}
        fallback={
          <>
            <span class="rail-nav-title">Workspaces</span>
            <div class="rail-nav-tools">
              <button class="rail-icon-button" title="Search (⌘K)" aria-label="Search" onClick={props.onToggleSearch}>
                <Icon name="search" />
              </button>
              <button
                class="rail-icon-button"
                title="Open a folder"
                aria-label="Open a folder"
                onClick={() => props.onNewProject?.()}
              >
                <Icon name="folder-plus" />
              </button>
              <button
                class="rail-icon-button"
                title="Collapse all"
                aria-label="Collapse all"
                onClick={() => props.onCollapseAll?.()}
              >
                <Icon name="collapse" />
              </button>
            </div>
          </>
        }
      >
        <input
          class="rail-search"
          type="search"
          placeholder="Filter sessions"
          value={props.query}
          onInput={(event) => props.onQuery(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape") props.onToggleSearch()
          }}
        />
      </Show>
    </div>
  )
}
