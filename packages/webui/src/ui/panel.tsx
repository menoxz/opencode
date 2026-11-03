import { Show } from "solid-js"
import type { JSX } from "solid-js"

/**
 * `Panel` — le conteneur de zone (contrat des composants §1).
 *
 * Une seule raison d'exister : `packages/webui/src` n'avait aucune primitive de conteneur. Chaque
 * surface redessinait sa carte, avec son filet et son rayon à elle — c'est ainsi que 61 rayons
 * littéraux ont pu cohabiter avec un contrat de 4 rayons.
 *
 * Frontière : jamais pour espacer (c'est le rôle de `gap`), jamais pour encadrer un élément unique.
 * Un panneau qui ne contient qu'une ligne est du bruit : il ajoute un cadre là où la densité demande
 * une ligne (ADR-014 §C).
 */
export function Panel(props: {
  title?: string
  actions?: JSX.Element
  footer?: JSX.Element
  children?: JSX.Element
  /** Une seule ligne par contenu : le panneau se resserre, il ne change pas de nature. */
  dense?: boolean
  /** `surface` (défaut) ou `plain` (sans fond, pour un panneau dans un panneau). */
  tone?: "surface" | "plain"
  /** Classe de l'appelant : elle **ajoute**, elle ne redessine pas la surface. */
  class?: string
}) {
  return (
    <section
      class={["ui-panel", props.class].filter(Boolean).join(" ")}
      classList={{ "is-dense": props.dense, "is-plain": props.tone === "plain" }}
    >
      <Show when={props.title || props.actions}>
        <header class="ui-panel-head">
          <Show when={props.title}>
            <h3 class="ui-panel-title">{props.title}</h3>
          </Show>
          <Show when={props.actions}>
            <div class="ui-panel-actions">{props.actions}</div>
          </Show>
        </header>
      </Show>
      <div class="ui-panel-body">{props.children}</div>
      <Show when={props.footer}>
        <footer class="ui-panel-foot">{props.footer}</footer>
      </Show>
    </section>
  )
}
