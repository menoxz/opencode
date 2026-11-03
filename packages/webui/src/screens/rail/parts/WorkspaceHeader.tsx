import { Show } from "solid-js"

/**
 * `WorkspaceHeader` — l'en-tête de la zone de navigation : titre, recherche, et deux commandes.
 *
 * Décision 4-A : la recherche est **intégrée** et filtre au vol. Contrainte mesurée : à 280 px, un
 * titre et un champ ne tiennent pas sur la même ligne — quand la recherche est ouverte, elle prend la
 * place du titre. C'est un basculement d'état, pas un empilement.
 *
 * Les trois commandes sont des glyphes textuels (`+`, `⌕`, `⇥`) faute de jeu d'icônes : ils sont
 * lisibles, traduisibles, et n'ajoutent aucun fichier.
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
                ⌕
              </button>
              <button class="rail-icon-button" title="Open a folder" aria-label="Open a folder" onClick={() => props.onNewProject?.()}>
                +
              </button>
              <button class="rail-icon-button" title="Collapse all" aria-label="Collapse all" onClick={() => props.onCollapseAll?.()}>
                ⇥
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
