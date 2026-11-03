import { Show } from "solid-js"
import { Icon } from "../../../ui/icons"
import { Row } from "../../../ui/row"

/**
 * `NavStates` — les trois états transitoires de la zone de navigation, sortis de l'assembleur.
 *
 * ADR-014 règle 5 : un assembleur compose, il ne rend pas de contenu.
 *
 * L'état vide distingue désormais **trois** causes, parce qu'elles demandent trois gestes différents :
 * un filtre sans résultat (vider le filtre), une portée de dossier sans résultat (retirer la portée),
 * et aucune session du tout (ouvrir un dossier). Les confondre laissait l'utilisateur devant un
 * message qui ne correspondait pas à ce qu'il avait fait.
 *
 * Aucune animation : trois blocs gris, pas un scintillement (ADR-013 §1).
 */
export function NavStates(props: {
  state: "loading" | "ready" | "error"
  error?: string
  empty: boolean
  filtering: boolean
  scoped: boolean
  query: string
  onRetry?: () => void
  onOpenFolder?: () => void
  onClear: () => void
}) {
  const message = () => {
    if (props.filtering) return `Nothing matches “${props.query.trim()}”.`
    if (props.scoped) return "Nothing in this folder."
    return "No session yet."
  }

  const action = () => (props.filtering ? "Clear the filter" : props.scoped ? "Clear the folder" : "Open a folder")

  return (
    <>
      <Show when={props.state === "loading"}>
        <div class="rail-skeleton" />
        <div class="rail-skeleton" />
        <div class="rail-skeleton" />
      </Show>

      <Show when={props.state === "error"}>
        <div class="rail-state">
          <p class="rail-state-error">{props.error ?? "Could not load sessions."}</p>
          <button class="rail-state-action" onClick={() => props.onRetry?.()}>
            Retry
          </button>
        </div>
      </Show>

      <Show when={props.state === "ready" && props.empty}>
        <div class="rail-state">
          <p class="rail-state-text">{message()}</p>
          <Show
            when={props.filtering || props.scoped}
            fallback={<Row leading={<Icon name="folder-plus" />} label="Open a folder" onClick={props.onOpenFolder} />}
          >
            <Row leading={<Icon name="search" />} label={action()} onClick={props.onClear} />
          </Show>
        </div>
      </Show>
    </>
  )
}
