import { Show, createSignal } from "solid-js"
import { AgentTree } from "./AgentTree"
import { AgentChat } from "./AgentChat"
import type { createAgentsState } from "../agents-state"

/**
 * `AgentsPanel` — panneau latéral **redimensionnable** des sous-agents.
 *
 * Correction du 2026-11-08, après trois défauts constatés sur la page réelle :
 *
 *  1. **la place n'était pas la bonne.** La barre était posée entre le fil et le compositeur, où
 *     vivaient déjà la bande de tâches et le compositeur lui-même : deux contrôles d'état empilés dans
 *     la même bande. Le bouton vit désormais dans la barre de navigation (`ThreadHead`), à côté du goal,
 *     qui est la zone réservée à la navigation et qui ne portait rien d'autre.
 *  2. **le tiroir encombrait le chat.** Ouvert sous le fil, il prenait sa hauteur : le fil tombait à
 *     253 px sur 917, et l'utilisateur ne pouvait plus parler à son agent principal pendant qu'il
 *     lisait un sous-agent. Le panneau est maintenant **latéral**, et `.thread` réserve sa largeur par
 *     un `padding-right` : le fil se rétrécit au lieu d'être rogné, et le compositeur reste entier.
 *  3. **la hiérarchie n'était pas visible.** Une liste plate ne montre pas des petits-enfants. L'arbre
 *     imbriqué (`AgentTree`) affiche la profondeur réelle, mesurée à 2 niveaux.
 *
 * La largeur est bornée : sous 260 px le titre d'un agent ne tient plus, au-delà de 640 px le panneau
 * mange le fil. Elle se règle par le bord gauche et se retient tant que l'écran vit.
 */
export function AgentsPanel(props: { state: ReturnType<typeof createAgentsState> }) {
  const [selected, setSelected] = createSignal<string>()

  const close = () => {
    setSelected(undefined)
    props.state.setOpen(false)
  }

  return (
    <Show when={props.state.open()}>
      <aside class="agents-panel" style={{ "--agents-width": `${props.state.width()}px` }} aria-label="Sub-agents">
        <div
          class="agents-grip"
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize sub-agents panel"
          onPointerDown={(event) => props.state.startResize(event)}
        />

        <header class="agents-head">
          <Show
            when={selected()}
            fallback={
              <>
                <span class="agents-title">Sub-agents</span>
                <span class="agents-total">{props.state.count()}</span>
                <Show when={props.state.busy()}>
                  <span class="agents-live">working</span>
                </Show>
              </>
            }
          >
            <button type="button" class="agents-back" onClick={() => setSelected(undefined)}>
              ← All agents
            </button>
          </Show>
          <button type="button" class="agents-close" aria-label="Close sub-agents" onClick={close}>
            ✕
          </button>
        </header>

        <div class="agents-body">
          <Show
            when={selected()}
            fallback={
              <Show
                when={props.state.count() > 0}
                fallback={<p class="agents-empty">No sub-agents in this session.</p>}
              >
                <AgentTree nodes={props.state.nodes()} statuses={props.state.statuses} onOpen={setSelected} />
              </Show>
            }
          >
            {(id) => <AgentChat id={id()} />}
          </Show>
        </div>
      </aside>
    </Show>
  )
}
