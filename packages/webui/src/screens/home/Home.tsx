import { Show, createSignal } from "solid-js"
import type { AgentSummary } from "../../transport/agents"
import type { CommandView } from "../../transport/commands"
import type { ProviderListing } from "../../transport/providers"
import type { ModelChoice } from "../../transport/config"
import { welcomeCopy } from "./model"
import { StartComposer, type StartPayload } from "./parts/StartComposer"
import { Welcome } from "./parts/Welcome"

/**
 * `Home` — l'écran de départ, quand aucune session n'est ouverte.
 *
 * Il ne fait qu'une chose : **commencer**. L'ancienne version expliquait ce qu'est une session et
 * proposait deux boutons ; une explication n'est pas un point de départ.
 *
 * Ce que l'écran reçoit et ce qu'il possède :
 *  - il **reçoit** agents, fournisseurs, commandes, dossiers, espaces de travail et version : la coquille
 *    les tient (`transport/`), et un écran n'importe pas `transport/` (ADR-014) ;
 *  - il **possède** la frappe et les choix locaux (agent, modèle, fichiers) : c'est de la présentation ;
 *  - il **remonte** un envoi par `onStart`, et rien d'autre — créer la session appartient à la coquille.
 */
export function Home(props: {
  agents: AgentSummary[]
  providers?: ProviderListing
  providersLoading?: boolean
  /** Le modèle que le serveur applique si ni l'utilisateur ni l'agent n'en imposent un (`/config`). */
  defaultModel?: ModelChoice
  commands: CommandView[]
  folders: Array<{ name: string; path: string; kind: "file" | "directory" }>
  workspaces: Array<{ name: string; path: string }>
  scope?: string
  onScope: (path: string | undefined) => void
  /** Ouvre le parcours d'ajout d'un dossier. */
  onAddFolder?: () => void
  version?: string
  busy?: boolean
  onStart: (payload: StartPayload) => void | Promise<void>
  onStop?: () => void
}) {
  const copy = welcomeCopy()
  const [sending, setSending] = createSignal(false)

  return (
    <section class="home">
      <Welcome title={copy.title} version={props.version} />
      <StartComposer
        agents={props.agents}
        providers={props.providers}
        providersLoading={props.providersLoading}
        defaultModel={props.defaultModel}
        commands={props.commands}
        folders={props.folders}
        workspaces={props.workspaces}
        scope={props.scope}
        onScope={props.onScope}
        onAddFolder={props.onAddFolder}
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
        <p class="home-note">No agent is available yet — the composer will send with the server default.</p>
      </Show>
    </section>
  )
}
