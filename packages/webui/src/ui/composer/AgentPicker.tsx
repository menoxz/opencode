import { For, Show, createEffect, createMemo, createSignal } from "solid-js"
import { Icon } from "../icons"
import { SearchField } from "./SearchField"
import { usePopover } from "../popover"
import { defaultAgentName } from "./defaults"
import type { AgentSummary } from "../../transport/agents"

/**
 * Placement du panneau d'agents — `up` quand l'espace **sous** le déclencheur ne tient pas la liste.
 *
 * Le défaut corrigé (M2 de D-0009) : le panneau s'ouvrait toujours vers le bas, donc quand la pastille
 * était près du bas de la fenêtre il sortait du viewport — et le seul moyen de le voir était de
 * re-défiler le fil, ce qui change la position du déclencheur et referme le panneau.
 *
 * `usePopover` ne positionne rien (il ne gère que la fermeture) et un `flip` CSS ne peut pas comparer
 * une hauteur à l'espace restant : le calcul est donc fait ici, en fonction pure, mesuré à chaque
 * ouverture. Aucune écriture sur le fil — seule la hauteur du panneau change.
 */
export type MenuPlacement = "up" | "down"

/** Hauteur souhaitée de la liste, identique au `max-height` historique de `.start-list`. */
export const MENU_LIST_HEIGHT = 260

/** Marge déclencheur/bord, identique à `--space-2` (8 px) du `calc()` CSS. */
export const MENU_GAP = 8

export interface MenuAnchor {
  top: number
  bottom: number
}

/** `down` si la liste tient sous le déclencheur, sinon `up` (quitte à réduire sa hauteur). */
export function menuPlacement(anchor: MenuAnchor, viewportHeight: number, menuHeight: number): MenuPlacement {
  return viewportHeight - anchor.bottom >= menuHeight ? "down" : "up"
}

/** Espace réellement disponible du côté retenu : le panneau y est plafonné s'il est plus court. */
export function menuMaxHeight(
  anchor: MenuAnchor,
  viewportHeight: number,
  placement: MenuPlacement,
  gap: number = MENU_GAP,
): number {
  const room = placement === "down" ? viewportHeight - anchor.bottom - gap : anchor.top - gap
  return Math.max(0, Math.floor(room))
}

/**
 * `AgentPicker` — choisir l'agent qui recevra le message, **avec recherche**.
 *
 * Un agent décide de la conduite : il n'y a pas de « bon » défaut pour tout le monde, donc le choix est
 * explicite et visible au-dessus du champ, pas caché dans un menu de réglages.
 *
 * La recherche existe parce que le serveur en expose **neuf** (`Default`, `build`, `autonome`,
 * `designer`, `lean`, `orchestrator`, `plan`, `product-manager`, `swarm`, relevé le 2026-11-03) et que la
 * liste grandit avec les plugins : une rangée de pastilles ne tient pas au-delà de cinq, une liste
 * filtrée tient toujours.
 *
 * « Default agent » reste une entrée : c'est l'état réel quand on n'a rien choisi — le serveur applique
 * son propre défaut, que l'interface ne connaît pas.
 */
export function AgentPicker(props: {
  agents: AgentSummary[]
  agent?: string
  onAgent: (name: string | undefined) => void
}) {
  const { open, setOpen, ref: popoverRef } = usePopover()
  const [query, setQuery] = createSignal("")
  const [placement, setPlacement] = createSignal<MenuPlacement>("down")

  let trigger: HTMLButtonElement | undefined
  let panel: HTMLDivElement | undefined

  // Mesure **à chaque ouverture** : la pastille s'est déplacée avec le fil depuis la dernière fois, et
  // un calcul fait au montage mentirait au deuxième clic. On mesure le déclencheur (la pastille), pas
  // son conteneur : c'est lui que l'œil situe. Rien n'est écrit sur le fil — la seule chose qui change
  // est la hauteur du panneau, donc le fil ne défile pas.
  const place = () => {
    const anchor = trigger?.getBoundingClientRect()
    if (!anchor) return
    const viewport = window.innerHeight || 0
    const next = menuPlacement(anchor, viewport, MENU_LIST_HEIGHT)
    setPlacement(next)
    panel?.style.setProperty("--start-menu-max", `${menuMaxHeight(anchor, viewport, next)}px`)
  }

  const toggle = () => {
    const next = !open()
    // Mesure **avant** de rendre le panneau : la classe d'ancrage et la hauteur sont justes du premier coup.
    if (next) place()
    setOpen(next)
  }

  createEffect(() => {
    if (!open()) return
    place()
  })

  const filtered = createMemo(() => {
    const needle = query().trim().toLowerCase()
    if (needle.length === 0) return props.agents
    return props.agents.filter(
      (agent) =>
        agent.name.toLowerCase().includes(needle) || (agent.description ?? "").toLowerCase().includes(needle),
    )
  })

  // L'agent **résolu** quand rien n'est choisi : le serveur en applique un, la pastille doit le nommer
  // (demande du 2026-11-07). « Default agent » ne reste que si la liste n'est pas encore chargée.
  const label = () => props.agent ?? defaultAgentName(props.agents) ?? "Default agent"

  const choose = (name: string | undefined) => {
    props.onAgent(name)
    setOpen(false)
    setQuery("")
  }

  return (
    <div class="start-picker" classList={{ "start-picker-up": placement() === "up" }} ref={popoverRef}>
      <button
        class="start-chip"
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open() ? "true" : "false"}
        onClick={toggle}
        ref={(element) => {
          trigger = element
        }}
      >
        <Icon name="bot" />
        <span>{label()}</span>
        <Icon name="caret" />
      </button>

      <Show when={open()}>
        <div
          class="start-menu"
          role="dialog"
          aria-label="Choose an agent"
          ref={(element) => {
            panel = element
          }}
        >
          <SearchField             value={query()}             onValue={setQuery}             placeholder="Search agents"             label="Search agents"             onEscape={() => setOpen(false)}           />
          <ul class="start-list" role="listbox" aria-label="Agents">
            <li>
              <button
                class="start-option"
                classList={{ "is-picked": props.agent === undefined }}
                type="button"
                role="option"
                aria-selected={props.agent === undefined ? "true" : "false"}
                onClick={() => choose(undefined)}
              >
                <span class="start-option-name">Default agent</span>
                <span class="start-option-detail">the server decides</span>
              </button>
            </li>
            <For each={filtered()}>
              {(agent) => (
                <li>
                  <button
                    class="start-option"
                    classList={{ "is-picked": props.agent === agent.name }}
                    type="button"
                    role="option"
                    aria-selected={props.agent === agent.name ? "true" : "false"}
                    onClick={() => choose(agent.name)}
                  >
                    <span class="start-option-name">{agent.name}</span>
                    <Show when={agent.description}>
                      <span class="start-option-detail">{agent.description}</span>
                    </Show>
                  </button>
                </li>
              )}
            </For>
            <Show when={filtered().length === 0}>
              <li class="start-empty">No agent matches “{query()}”</li>
            </Show>
          </ul>
        </div>
      </Show>
    </div>
  )
}
