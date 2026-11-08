import { For, Show, createMemo } from "solid-js"
import { sectionKey, sections } from "../../../domain/sections"
import type { Section } from "../../../domain/sections"
import type { ThreadTurn } from "../../../domain/thread"
import { TraceList } from "./TraceList"
import { TurnText } from "./TurnText"
import { TurnUser } from "./TurnUser"

/**
 * `Turn` — un message du fil, affiché **à plat**, dans l'ordre du serveur.
 *
 * **Plus de bloc de trajectoire** (demande du 2026-11-08). Les versions précédentes repliaient
 * raisonnements et outils derrière un en-tête « N calls · M steps » qu'il fallait déplier : mesuré, 784
 * trajectoires sur ~1 000 ne contenaient qu'une ligne, et les autres demandaient un clic pour être lues.
 * Un pli qui cache une ligne coûte plus qu'il ne rapporte, et un pli qui cache trois lignes oblige à
 * cliquer pour comprendre un tour. Tout est donc rendu directement : la trace d'un tour se lit comme son
 * récit, dans l'ordre où il s'est passé.
 *
 * Les **sections** restent, mais seulement pour l'ordre de lecture : un texte suivi de travail passe
 * au-dessus du bloc (`domain/sections.ts`), parce que c'est ainsi que le serveur émet — annonce, puis
 * action. Sans pli, cette règle ne fait plus que placer le texte au bon endroit.
 *
 * Ce qui reste replié : **le raisonnement seul**, et fermé par défaut. C'est un brouillon, il double la
 * longueur du tour, et son en-tête (`thinking` + arc) dit qu'il travaille sans occuper l'écran.
 */
export function Turn(props: {
  turn: ThreadTurn | (() => ThreadTurn)
  now?: () => number
  /** Conservé pour l'API de `TurnList` ; plus lu : sans pli, il n'y a plus d'ouverture à piloter. */
  sessionRunning?: boolean
}) {
  /** La ligne reçoit tantôt un tour, tantôt un accesseur : `TurnList` en fournit un pour que le nœud
   *  survive aux mises à jour, un test ou un usage isolé peut fournir une valeur. */
  const view = (): ThreadTurn => (typeof props.turn === "function" ? props.turn() : props.turn)

  // Un tour utilisateur a sa propre identité : trace d'une demande déjà envoyée, en lecture, sans
  // séquence. Il délègue au lieu de multiplier les `Show` négatifs ici.
  if (view().role === "user") return <TurnUser text={view().text} at={view().at} />

  const streaming = createMemo(() => view().streaming)
  const items = createMemo(() =>
    sections(view().entries).map((section, index) => ({
      key: sectionKey(section, index),
      section,
    })),
  )
  const byKey = createMemo(() => new Map(items().map((item) => [item.key, item.section] as const)))
  const keys = createMemo(() => items().map((item) => item.key))

  return (
    <article class="turn" classList={{ "is-live": streaming() }}>
      <Show when={streaming()}>
        <header class="turn-head">
          <span class="turn-live" aria-hidden="true" />
        </header>
      </Show>

      <For each={keys()}>
        {(key) => {
          const section = () => byKey().get(key)
          // Le rétrécissement passe par une variable locale : deux appels d'un accesseur ne se
          // rétrécissent pas l'un l'autre pour le compilateur.
          const trace = (): Extract<Section, { kind: "trace" }> | undefined => {
            const value = section()
            return value?.kind === "trace" ? value : undefined
          }
          const text = (): Extract<Section, { kind: "text" }> | undefined => {
            const value = section()
            return value?.kind === "text" ? value : undefined
          }
          return (
            <Show
              when={trace()}
              fallback={
                <Show when={text()}>
                  {(value) => <TurnText text={value().text} role="assistant" streaming={streaming()} />}
                </Show>
              }
            >
              {(value) => (
                <div class="turn-flow">
                  <TraceList entries={value().entries} now={props.now} />
                </div>
              )}
            </Show>
          )
        }}
      </For>
    </article>
  )
}
