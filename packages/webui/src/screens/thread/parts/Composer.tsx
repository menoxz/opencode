import { For, Show, createSignal } from "solid-js"
import { Button } from "../../../ui/button"
import { Icon } from "../../../ui/icons"
import type { AgentSummary } from "../../../transport/agents"
import { streamCopy, threadCopy } from "../model"

/**
 * `Composer` — la saisie d'un message, et le seul contrôle d'écriture du fil.
 *
 * Ce qui est décidé ici, et pourquoi :
 *  - **Entrée envoie, Maj+Entrée va à la ligne**, et la hauteur est **bornée** (`--composer-h`,
 *    redimensionnable). Une zone qui grandit toute seule pousse le bouton hors de l'écran au moment
 *    où le curseur l'atteint ;
 *  - **le brouillon survit à un échec** : on ne vide qu'après un envoi accepté ;
 *  - **le choix de l'agent est un rang de boutons, pas un `<select>`** : les conventions du paquet
 *    interdisent le `<select>` natif, et `ui/Select` n'existe pas encore. Un rang de deux ou trois
 *    boutons est plus rapide qu'un menu pour ce nombre d'options, et il est atteignable au clavier ;
 *  - **« Stop » remplace l'envoi** quand un tour tourne : deux actions ne peuvent pas être vraies en
 *    même temps, et un bouton grisé pendant qu'on attend est une des raisons pour lesquelles on
 *    ferme l'onglet.
 *
 * **Pas de sélecteur de modèle, et c'est une mesure** : le seul point d'entrée qui liste les modèles
 * (`GET /config/providers`) rend les **clés d'API des fournisseurs en clair** dans son corps
 * (605 602 octets, relevé le 2026-11-03). Le charger dans une page publierait les identifiants à tout
 * script de l'onglet. Le corps du prompt accepte `agent` (`OpenAPI`, même jour) — c'est donc l'agent,
 * et lui seul, qui se choisit ici.
 */
export function Composer(props: {
  disabled?: boolean
  busy?: boolean
  agents: AgentSummary[]
  agent?: string
  onAgent: (name: string | undefined) => void
  onSend: (text: string) => boolean | Promise<boolean>
  onStop: () => void
}) {
  const copy = threadCopy()
  const live = streamCopy()
  const [value, setValue] = createSignal("")
  const [sending, setSending] = createSignal(false)

  const submit = async () => {
    const text = value().trim()
    if (!text || props.disabled || sending()) return
    setSending(true)
    try {
      const accepted = await props.onSend(text)
      if (accepted) setValue("")
    } finally {
      setSending(false)
    }
  }

  return (
    <form
      class="composer"
      onSubmit={(event) => {
        event.preventDefault()
        void submit()
      }}
    >
      <Show when={props.agents.length > 1}>
        <div class="composer-agents" role="group" aria-label={live.agent}>
          <button
            class="composer-agent"
            classList={{ "is-picked": props.agent === undefined }}
            type="button"
            aria-pressed={props.agent === undefined ? "true" : "false"}
            onClick={() => props.onAgent(undefined)}
          >
            {live.agentDefault}
          </button>
          <For each={props.agents}>
            {(agent) => (
              <button
                class="composer-agent"
                classList={{ "is-picked": props.agent === agent.name }}
                type="button"
                title={agent.description}
                aria-pressed={props.agent === agent.name ? "true" : "false"}
                onClick={() => props.onAgent(agent.name)}
              >
                {agent.name}
              </button>
            )}
          </For>
        </div>
      </Show>

      <textarea
        class="composer-input"
        aria-label="Message"
        placeholder={copy.placeholder}
        rows={2}
        value={value()}
        disabled={props.disabled}
        onInput={(event) => setValue(event.currentTarget.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault()
            void submit()
          }
        }}
      />

      <div class="composer-actions">
        <Show when={sending()}>
          <span class="composer-note">{copy.sending}</span>
        </Show>
        <Show
          when={props.busy}
          fallback={
            <Button
              type="submit"
              icon={<Icon name="send" />}
              disabled={props.disabled || sending() || value().trim().length === 0}
            >
              {copy.send}
            </Button>
          }
        >
          <Button variant="quiet" icon={<Icon name="stop" />} onClick={() => props.onStop()}>
            {live.stop}
          </Button>
        </Show>
      </div>
    </form>
  )
}
