import { Show } from "solid-js"
import { RailEmpty } from "./RailEmpty"

/**
 * `NavStates` — les trois états transitoires de la zone de navigation, sortis de l'assembleur.
 *
 * ADR-014 règle 5 : un assembleur compose, il ne rend pas de contenu. Les squelettes, le bandeau
 * d'erreur et l'état vide vivaient dans `Rail.tsx`, ce qui en faisait le seul fichier de l'écran à
 * dessiner quelque chose — et le seul qu'on ne pouvait pas relire sans traverser toute la logique de
 * présentation.
 *
 * Aucune animation : trois blocs gris, pas un scintillement (ADR-013 §1). Un squelette qui pulse
 * attire l'œil sur ce qui n'existe pas encore.
 */
export function NavStates(props: {
  state: "loading" | "ready" | "error"
  error?: string
  empty: boolean
  filtering: boolean
  query: string
  onRetry?: () => void
  onOpenFolder?: () => void
  onClear: () => void
}) {
  return (
    <>
      <Show when={props.state === "loading"}>
        <div class="rail-skeleton" />
        <div class="rail-skeleton" />
        <div class="rail-skeleton" />
      </Show>

      <Show when={props.state === "error"}>
        <div class="rail-state">
          <p class="rail-state-error">{props.error ?? "Could not load workspaces."}</p>
          <button class="rail-state-action" onClick={() => props.onRetry?.()}>
            Retry
          </button>
        </div>
      </Show>

      <Show when={props.state === "ready" && props.empty}>
        <RailEmpty filtering={props.filtering} query={props.query} onOpenFolder={props.onOpenFolder} onClear={props.onClear} />
      </Show>
    </>
  )
}
