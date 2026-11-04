import { Show, createEffect } from "solid-js"
import { Icon } from "../../../ui/icons"
import { Tooltip } from "../../../ui/Tooltip"
import { ScopeMenu } from "./ScopeMenu"

/**
 * `WorkspaceHeader` — l'en-tête de la zone de navigation : titre, portée, et deux commandes.
 *
 * Décision 4-A : la recherche est **intégrée** et filtre au vol. Contrainte mesurée : à 280 px, un
 * titre et un champ ne tiennent pas sur la même ligne — quand la recherche est ouverte, elle prend la
 * place du titre. C'est un basculement d'état, pas un empilement.
 *
 * Deux commandes seulement, et les deux font quelque chose :
 *  - **dossier+** ouvre le parcours et pose une portée sur le rail ;
 *  - **chevron** replie le rail (`⌘B` fait la même chose). L'ancien « tout replier » a disparu : il
 *    repliait les projets, ce qui est déjà l'état par défaut.
 *
 * La portée s'affiche en clair sous le titre, avec son chemin : sans cela, un rail filtré et un rail
 * vide se ressemblent, et l'utilisateur cherche des sessions qui existent.
 */
export function WorkspaceHeader(props: {
  query: string
  searching: boolean
  scope?: string
  onClearScope?: () => void
  /** Dossiers proposés pour le dossier de démarrage : la même liste que le rail. */
  folders?: Array<{ name: string; path: string }>
  onScope?: (path: string | undefined) => void
  onQuery: (value: string) => void
  onToggleSearch: () => void
  onNewProject?: () => void
  onHide: () => void
}) {
  let input: HTMLInputElement | undefined
  let loupe: HTMLButtonElement | undefined

  /**
   * Le champ prend le focus **à l'ouverture**. Relevé le 2026-11-03 : `⌘K` affichait bien le champ,
   * mais le focus restait sur la page — il fallait tabuler pour écrire, ce qui annule l'intérêt du
   * raccourci. Le focus est posé après le rendu, jamais avant (`queueMicrotask`) : au moment de
   * l'effet, l'élément n'existe pas encore.
   */
  createEffect(() => {
    if (props.searching) queueMicrotask(() => input?.focus())
  })

  return (
    <div class="rail-nav-head-group">
      <div class="rail-nav-head">
        <Show
          when={props.searching}
          fallback={
            <>
              <span class="rail-nav-title">Workspaces</span>
              <div class="rail-nav-tools">
                <Tooltip label="Search (⌘K)" side="bottom">
                  <button ref={loupe} class="rail-icon-button" aria-label="Search" onClick={props.onToggleSearch}>
                    <Icon name="search" />
                  </button>
                </Tooltip>
                <Tooltip label="Scope to a folder" side="bottom">
                  <button
                    class="rail-icon-button"
                    aria-label="Scope to a folder"
                    onClick={() => props.onNewProject?.()}
                  >
                    <Icon name="folder-plus" />
                  </button>
                </Tooltip>
                <Tooltip label="Hide sidebar (⌘B)" side="bottom">
                  <button class="rail-icon-button" aria-label="Hide sidebar" onClick={() => props.onHide()}>
                    <Icon name="collapse" />
                  </button>
                </Tooltip>
              </div>
            </>
          }
        >
          <input
            ref={input}
            class="rail-search"
            type="search"
            placeholder="Filter sessions"
            aria-label="Filter sessions"
            value={props.query}
            onInput={(event) => props.onQuery(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key !== "Escape") return
              event.preventDefault()
              props.onToggleSearch()
              // Le focus revient **à l'ouvreur** : une recherche fermée au clavier qui renvoie le
              // focus au document oblige à repartir du début de la page (WCAG 2.4.3).
              queueMicrotask(() => loupe?.focus())
            }}
          />
        </Show>
      </div>

      <ScopeMenu
        scope={props.scope}
        folders={props.folders ?? []}
        onScope={(path) => props.onScope?.(path)}
      />
    </div>
  )
}
