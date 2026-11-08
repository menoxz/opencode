import { For, Show, createMemo } from "solid-js"
import { sectionKey, sections, type Section } from "../../../domain/sections"
import type { ThreadTurn } from "../../../domain/thread"
import { TurnText } from "./TurnText"
import { TurnTrace } from "./TurnTrace"
import { TurnUser } from "./TurnUser"

/**
 * `Turn` — un message du fil, rendu **dans l'ordre réel du serveur**.
 *
 * Un tour n'est pas « une trajectoire puis un texte » : c'est une séquence de **sections**. Un texte de
 * l'agent clôt la trajectoire courante (demande du 2026-11-08), donc un tour qui écrit, agit, écrit,
 * agit produit : trajectoire → texte → trajectoire → texte. Rendre tout dans un seul pli regroupait les
 * outils de la fin avant le texte du milieu, et brouillait l'histoire du tour.
 *
 * La découpe appartient au domaine (`domain/sections.ts`), le rendu ne fait que suivre. Les sections
 * sont indexées par clé, comme les tours : `<For>` compare par identité, et une projection neuve rend
 * sinon chaque section « nouvelle » — donc détruit et recrée le pli à chaque token.
 */
export function Turn(props: {
  turn: ThreadTurn | (() => ThreadTurn)
  now?: () => number
  sessionRunning?: boolean
}) {
  /** La ligne reçoit tantôt un tour, tantôt un accesseur : `TurnList` en fournit un pour que le nœud
   *  survive aux mises à jour, un test ou un usage isolé peut fournir une valeur. */
  const view = (): ThreadTurn => (typeof props.turn === "function" ? props.turn() : props.turn)

  // Un tour utilisateur a sa propre identité : trace d'une demande déjà envoyée, en lecture, sans
  // séquence. Il délègue au lieu de multiplier les `Show` négatifs ici.
  if (view().role === "user") return <TurnUser text={view().text} at={view().at} />

  const streaming = createMemo(() => view().streaming)
  /**
   * Chaque section sait si elle est **encore celle sur laquelle la session travaille** : c'est vrai tant
   * que le tour tourne et qu'aucun texte de l'agent n'a été produit **après** elle. L'arc d'un bloc
   * d'outils tourne donc jusqu'au texte brut qui le clôt, et pas seulement pendant qu'un outil s'exécute
   * (demande du 2026-11-08).
   */
  const list = createMemo(() => {
    const all = sections(view().entries)
    return all.map((section, index) => ({
      key: sectionKey(section, index),
      section,
      live: streaming() && !all.slice(index + 1).some((next) => next.kind === "text"),
    }))
  })
  const byKey = createMemo(() => new Map(list().map((item) => [item.key, item] as const)))
  const keys = createMemo(() => list().map((item) => item.key))

  const asTrace = (section: Section | undefined) =>
    section?.kind === "trace" ? section : undefined
  const asText = (section: Section | undefined) => (section?.kind === "text" ? section : undefined)

  return (
    <article class="turn" classList={{ "is-live": streaming() }}>
      <Show when={streaming()}>
        <header class="turn-head">
          <span class="turn-live" aria-hidden="true" />
        </header>
      </Show>

      <For each={keys()}>
        {(key) => {
          const item = () => byKey().get(key)
          const section = () => item()?.section
          return (
            <Show
              when={asTrace(section())}
              fallback={
                <Show when={asText(section())}>
                  {(value) => <TurnText text={value().text} role="assistant" streaming={streaming()} />}
                </Show>
              }
            >
              {(value) => (
                <TurnTrace
                  entries={value().entries}
                  streaming={streaming()}
                  live={item()?.live}
                  sessionRunning={props.sessionRunning}
                  now={props.now}
                />
              )}
            </Show>
          )
        }}
      </For>
    </article>
  )
}
