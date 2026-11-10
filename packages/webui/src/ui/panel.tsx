import { Show, createMemo } from "solid-js"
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
  /**
   * La tête est lue **une seule fois** (`actions` est un accesseur JSX, donc il crée son composant à
   * chaque lecture : testé pour le titre puis inséré en créait deux). Même défaut que dans `Row`,
   * où la seconde instance, jamais posée dans la page, ouvrait quand même un panneau dans le
   * `document.body` — mesure du 2026-11-10.
   */
  const head = createMemo(() => ({ title: props.title, actions: props.actions }))

  return (
    <section
      class={["ui-panel", props.class].filter(Boolean).join(" ")}
      classList={{ "is-dense": props.dense, "is-plain": props.tone === "plain" }}
    >
      <Show when={head().title || head().actions}>
        <header class="ui-panel-head">
          <Show when={head().title}>
            <h3 class="ui-panel-title">{head().title}</h3>
          </Show>
          <Show when={head().actions}>
            <div class="ui-panel-actions">{head().actions}</div>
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
