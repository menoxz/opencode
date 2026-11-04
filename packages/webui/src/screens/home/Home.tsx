import { Show, createSignal } from "solid-js"
import type { AgentSummary } from "../../transport/agents"
import type { CommandView } from "../../transport/commands"
import type { ProviderListing } from "../../transport/providers"
import { welcomeCopy } from "./model"
import { StartComposer, type StartPayload } from "./parts/StartComposer"
import { Welcome } from "./parts/Welcome"

/**
 * `Home` — l'écran de départ, quand aucune session n'est ouverte.
 *
 * Il ne fait plus qu'une chose : **commencer**. L'ancienne version expliquait ce qu'est une session et
 * proposait deux boutons ; une explication n'est pas un point de départ, et celui qui ouvre l'outil veut
 * écrire une demande.
 *
 * Ce que l'écran reçoit et ce qu'il possède :
 *  - il **reçoit** les agents, les fournisseurs, les commandes, les dossiers et l'état d'occupation : la
 *    coquille les tient (`transport/`), et un écran n'importe pas `transport/` (ADR-014) ;
 *  - il **possède** la frappe et les choix locaux (agent, modèle, fichiers) : c'est de la présentation ;
 *  - il **remonte** un envoi par `onStart`, et rien d'autre — la création de session appartient à la
 *    coquille.
 *
 * `busy` existe pour que le bouton d'envoi devienne « Stop » : une session démarre et s'arrête depuis le
 * même endroit.
 */
export function Home(props: {
  agents: AgentSummary[]
  providers?: ProviderListing
  providersLoading?: boolean
  commands: CommandView[]
  folders: Array<{ name: string; path: string }>
  busy?: boolean
  onStart: (payload: StartPayload) => void | Promise<void>
  /** Facultatif : sans session ouverte, il n'y a rien à arrêter. */
  onStop?: () => void
}) {
  const copy = welcomeCopy()
  const [sending, setSending] = createSignal(false)

  return (
    <section class="home">
      <Welcome title={copy.title} hint={copy.hint} />
      <StartComposer
        agents={props.agents}
        providers={props.providers}
        providersLoading={props.providersLoading}
        commands={props.commands}
        folders={props.folders}
        busy={props.busy ?? sending()}
        onStop={props.onStop}
        onSend={async (payload) => {
          setSending(true)
          try {
            await props.onStart(payload)
          } finally {
            setSending(false)
          }
        }}
      />
      <Show when={props.agents.length === 0}>
        <p class="home-note">
          No agent is available yet — the composer will send with the server default.
        </p>
      </Show>
    </section>
  )
}
