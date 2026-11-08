import { For, Show, createEffect, createMemo, createResource, createSignal, onCleanup, onMount } from "solid-js"
import { agentCount, agentDuration, agentTree, flattenAgents } from "../../../domain/agents"
import { subscribeChat } from "../../../shell/live"
import { listChildSessions } from "../../../transport/session"
import { AgentChat } from "./AgentChat"

/**
 * `AgentsPanel` — les sous-agents qui travaillent, **sans quitter le chat**.
 *
 * Demande du 2026-11-08 : « une vue intuitive sur tout le tableau d'agents travaillant tout en discutant
 * avec l'agent principal », et l'écran des sous-agents doit « s'intégrer parfaitement au chat qui
 * restera toujours affiché ».
 *
 * **Où il s'accroche, et pourquoi.** L'accès est une barre compacte placée **entre le fil et le
 * composeur**, dans la zone d'état où l'on regarde déjà pour savoir ce qui se passe. Elle est **absente
 * au repos** : aucune barre quand aucun sous-agent n'existe, donc le fil reste intact dans l'immense
 * majorité des sessions (règle du silence au repos, ADR-013 §1). Le panneau s'ouvre **en tiroir**, sous
 * le fil, dont la hauteur est bornée pour que le chat reste lisible et le composeur atteignable : la
 * contrainte explicite (« le chat restera toujours affiché ») est tenue par le flux, pas par une
 * superposition.
 *
 * **Pourquoi pas une colonne latérale**, alors que c'était l'intention de départ : le conteneur du fil
 * est une `grid` sans position propre, et il héberge déjà les poignées de largeur. Y poser un panneau
 * absolu aurait demandé de rendre ce conteneur positionné, au risque de décaler les poignées — une
 * régression sur une fonction existante, pour un gain de présentation. Mesuré le 2026-11-08 : tiroir à
 * 34 vh, le fil conserve sa zone de lecture ; à 46 vh il tombait à 253 px sur 917.
 *
 * **Liste indentée plutôt qu'arbre dessiné.** Peu de nœuds, profondeur faible (mesuré : un parent,
 * quelques enfants, parfois un petit-enfant). Un graphe à traits diagonaux coûte de la largeur et se lit
 * mal au-delà de deux niveaux ; un filet vertical par niveau donne la même information de parenté sans
 * voler la place du texte, et survit à une fenêtre étroite.
 *
 * **Pourquoi les enfants sont rechargés.** Une sous-session naît pendant le tour : la liste bouge. Un
 * rafraîchissement borné (4 s, panneau ouvert seulement) suffit — il n'existe pas d'événement serveur
 * documenté pour « un enfant est né », et poller au repos serait du gaspillage pur.
 */
export function AgentsPanel(props: { rootId: string }) {
  const [open, setOpen] = createSignal(false)
  const [selected, setSelected] = createSignal<string>()
  /** Statut de chaque sous-session, tenu **ici** : un seul abonnement par agent, pas un par ligne. */
  const [statuses, setStatuses] = createSignal<Record<string, { status: string; messages: number }>>({})

  const [sessions, { refetch }] = createResource(async () => listChildSessions())

  onMount(() => {
    const timer = setInterval(() => {
      if (open()) void refetch()
    }, 4000)
    onCleanup(() => clearInterval(timer))
  })

  const nodes = createMemo(() => flattenAgents(agentTree(props.rootId, sessions() ?? [])))
  const count = createMemo(() => agentCount(agentTree(props.rootId, sessions() ?? [])))
  const busy = createMemo(() => Object.values(statuses()).some((entry) => entry.status === "busy"))

  // Un abonnement par agent présent, refait quand la liste change et défait proprement. `subscribeChat`
  // crée l'état à la demande : suivre un enfant ne demande aucune connexion supplémentaire, la coquille
  // applique déjà chaque trame à toutes les sessions suivies.
  createEffect(() => {
    const ids = nodes().map((node) => node.id)
    const stops = ids.map((id) =>
      subscribeChat(id, (state) =>
        setStatuses((previous) => {
          const known = previous[id]
          if (known && known.status === state.status && known.messages === state.order.length) return previous
          return { ...previous, [id]: { status: state.status, messages: state.order.length } }
        }),
      ),
    )
    onCleanup(() => {
      for (const stop of stops) stop()
    })
  })

  return (
    <Show when={count() > 0}>
      <div class="agents" classList={{ "is-open": open() }}>
        <button
          type="button"
          class="agents-bar"
          aria-expanded={open()}
          aria-label={open() ? "Hide sub-agents" : "Show sub-agents"}
          onClick={() => setOpen((value) => !value)}
        >
          <span class="agents-glyph" aria-hidden="true" />
          <span class="agents-count">
            {count()} {count() === 1 ? "sub-agent" : "sub-agents"}
          </span>
          <Show when={busy()}>
            <span class="agents-live">working</span>
          </Show>
          <span class="agents-chevron" aria-hidden="true">
            {open() ? "▾" : "▸"}
          </span>
        </button>

        <Show when={open()}>
          <div class="agents-body">
            <Show when={selected()} fallback={<AgentTree nodes={nodes()} statuses={statuses} onOpen={setSelected} />}>
              {(id) => (
                <div class="agents-detail">
                  <button type="button" class="agents-back" onClick={() => setSelected(undefined)}>
                    ← All agents
                  </button>
                  <AgentChat id={id()} />
                </div>
              )}
            </Show>
          </div>
        </Show>
      </div>
    </Show>
  )
}

/** La liste indentée : une ligne par agent, l'état lu dans le registre du panneau. */
function AgentTree(props: {
  nodes: ReturnType<typeof flattenAgents>
  statuses: () => Record<string, { status: string; messages: number }>
  onOpen: (id: string) => void
}) {
  return (
    <ol class="agents-list">
      <For each={props.nodes}>
        {(node) => {
          const state = () => props.statuses()[node.id]?.status ?? "idle"
          return (
            <li class="agents-row" classList={{ "is-busy": state() === "busy" }} style={{ "--depth": `${node.depth}` }}>
              <button type="button" class="agents-open" onClick={() => props.onOpen(node.id)}>
                <span class="agents-dot" aria-hidden="true" />
                <span class="agents-agent">{node.agent}</span>
                <span class="agents-title">{node.title || "untitled task"}</span>
                <span class="agents-time">{agentDuration(undefined)}</span>
              </button>
            </li>
          )
        }}
      </For>
    </ol>
  )
}
