import { Show, onCleanup, onMount } from "solid-js"
import type { AgentSummary } from "../../transport/agents"
import type { ProviderListing } from "../../transport/providers"
import type { ModelChoice } from "../../transport/config"
import type { Attachment } from "../../domain/attachments"
import { readAttachments, mergeAttachments } from "./files"
import { newer, older } from "./history"
import { createComposerState, type SessionSeed } from "./state"
import { applyMention } from "../../domain/mention"
import { commandGroups, type CommandView } from "../../transport/commands"
import { createSuggestions } from "./suggestions"
import { bindSessionSeed } from "./seed"
import { welcomeCopy } from "./copy"
import { AgentPicker } from "./AgentPicker"
import { variantRequest } from "./variants"
import { StartBar } from "./StartBar"
import { StartField, type StartFieldApi } from "./StartField"
import { StartSuggest } from "./StartSuggest"
import { WorkspacePicker } from "./WorkspacePicker"

export type StartPayload = {
  text: string
  agent?: string
  model?: { providerID: string; modelID: string }
  /** L'effort de raisonnement demandé (`high`, `max`, …), absent quand rien n'est choisi. */
  variant?: string
  attachments: Attachment[]
}

/**
 * StartComposer — contexte, saisie, pièces jointes, envoi, dans **un seul cadre** : pastilles
 * au-dessus (workspace, agent), puis le champ et sa barre (+, modèle, micro, envoi rond).
 */
export function Composer(props: {
  /**
   * La session à laquelle ce compositeur appartient. Absent sur l'accueil.
   *
   * C'est la clé qui manquait : le composant ne recevait **aucune** identité de session, donc rien ne
   * changeait quand on passait d'une session à l'autre et ses signaux internes survivaient (défaut
   * signalé le 2026-11-11).
   */
  sessionId?: string
  sessionSeed?: SessionSeed
  agents: AgentSummary[]
  providers?: ProviderListing
  providersLoading?: boolean
  /** Le modèle que le serveur applique si ni l'utilisateur ni l'agent n'en imposent un (`/config`). */
  defaultModel?: ModelChoice
  commands: CommandView[]
  folders: Array<{ name: string; path: string; kind: "file" | "directory" }>
  workspaces: Array<{ name: string; path: string }>
  /** `start` (accueil) ou `chat` (fil) : dans le fil, pas de workspace, et l agent descend dans la barre. */
  variant?: "start" | "chat"
  scope?: string
  onScope: (path: string | undefined) => void
  /** Ouvre le parcours d'ajout d'un dossier aux espaces de travail. */
  onAddFolder?: () => void
  busy?: boolean
  /**
   * L'envoi est **refusé** (`D-0027`, `Q2=b`) : l'agent affiché travaille déjà et le client n'a aucune
   * file à simuler. La raison est affichée près de la saisie — un bouton grisé muet se lit comme une
   * panne. Le bouton d'arrêt reste disponible : refuser d'écrire ne veut pas dire ne pas pouvoir arrêter.
   */
  sendBlocked?: boolean
  sendBlockedReason?: string
  /** Les prompts déjà envoyés dans cette session, du plus ancien au plus récent : `↑` les remonte. */
  history?: readonly string[]
  /** `mode` : `queue` met en file pendant une exécution, `steer` entre dans le tour en cours. */
  onSend: (payload: StartPayload, mode?: "queue" | "steer") => void | Promise<void>
  onStop?: () => void
}) {
  const copy = welcomeCopy()
  // Toute la saisie — texte, pièces jointes, agent, modèle, variante — vit dans `state.ts`, pour que
  // changer de session la remette à zéro d'un seul appel (voir `reset` plus bas).
  const { text, setText, attached, setAttached, rejected, setRejected, cursor, setCursor, dismissedAt, setDismissedAt, agent, setAgent, choice, model, files, applySession, recall, setRecall } =
    createComposerState({
      agents: () => props.agents,
      providers: () => props.providers,
      defaultModel: () => props.defaultModel,
    })

  /** Graine appliquée **une fois** par session (`seed.ts`) : une trame n'efface pas le brouillon. */
  bindSessionSeed({ sessionId: () => props.sessionId, seed: () => props.sessionSeed, apply: applySession })

  onMount(() => {
    const closeOutside = (event: PointerEvent) => {
      const target = event.target as Element | null
      // Le champ et le panneau lui-même ne ferment pas : on y clique pour choisir ou pour écrire.
      if (target?.closest(".start-suggest") || target?.closest(".start-input")) return
      setDismissedAt(cursor())
    }
    document.addEventListener("pointerdown", closeOutside, true)
    onCleanup(() => document.removeEventListener("pointerdown", closeOutside, true))
  })

  let field: StartFieldApi | undefined

  const suggestions = createSuggestions({
    text,
    cursor,
    dismissedAt,
    folders: () => props.folders,
    commands: () => props.commands,
  })
  const { mention, mentionMatches, folderMatches, fileMatches, commandMatchesList } = suggestions

  const read = (list: FileList | File[]) =>
    readAttachments(list, { reject: setRejected, accept: (ok) => setAttached((c) => mergeAttachments(c, ok)), insert: (ok) => field?.insert(ok) })
  // Entrée **met en file** pendant une exécution (`PromptQueue`), `Alt+S` **steer** dans le tour en
  // cours. Le texte n'est vidé qu'après un envoi qui n'a pas jeté.
  const submit = async (mode?: "queue" | "steer") => {
    if (props.sendBlocked) return
    const trimmed = text().trim()
    if (trimmed.length === 0) return
    const payload: StartPayload = {
      text: trimmed,
      agent: agent(),
      model: model(),
      variant: variantRequest(choice.variant()),
      attachments: files(),
    }
    await props.onSend(payload, mode)
    setText("")
    setAttached([])
  }
  /** Insère la complétion et remet le curseur après elle : sans ça, la frappe suivante part au début. */
  const place = (next: string) => {
    setText(next)
    setCursor(next.length)
    queueMicrotask(() => field?.caretToEnd())
  }

  const applyFolder = (path: string) => {
    const state = mention()
    if (state) place(applyMention(text(), state, path))
  }

  const applyCommand = (name: string) => {
    place(text().replace(/(?:^|\s)\/[\w-]*$/, (match) => `${match.startsWith(" ") ? " " : ""}/${name} `))
  }

  /** Le selecteur d agent : rangee haute sur l accueil, barre basse dans le fil. */
  const agentPicker = () => (
    <AgentPicker
      agents={props.agents}
      agent={agent()}
      onAgent={(name) => {
        setAgent(name)
        choice.clearPicked()
      }}
    />
  )

  return (
    <form
      class="start"
      onSubmit={(event) => {
        event.preventDefault()
        void submit(props.busy ? "queue" : undefined)
      }}
      onKeyDown={(event) => {
        // Même raccourci que le TUI (`keybind.ts` : « Steer the running turn »).
        if (event.altKey && event.key.toLowerCase() === "s") {
          event.preventDefault()
          void submit("steer")
          return
        }
        // `↑`/`↓` remontent l'historique des prompts (2026-11-08). Le panneau `@`/`/` ouvert garde les
        // flèches, et `↑` n'agit qu'au début du texte — au milieu d'une phrase, la flèche déplace le
        // curseur au lieu de remplacer la saisie par un ancien prompt.
        if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return
        if (mentionMatches().length > 0 || commandMatchesList().length > 0) return
        const list = props.history ?? []
        if (list.length === 0) return
        if (event.key === "ArrowUp" && (text().length > 0 || recall().index !== -1) && cursor() > 0) return
        const step = event.key === "ArrowUp" ? older(recall(), list, text()) : newer(recall(), list, text())
        event.preventDefault()
        setRecall(step.state)
        place(step.text)
      }}
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        event.preventDefault()
        if (event.dataTransfer?.files?.length) void read(event.dataTransfer.files)
      }}
    >
      <StartSuggest
        folders={folderMatches()}
        files={fileMatches()}
        groups={commandGroups(commandMatchesList())}
        onFolder={applyFolder}
        onCommand={applyCommand}
      />

      <Show when={props.variant !== "chat"}>
        <div class="start-tools">
          <WorkspacePicker current={props.scope} options={props.workspaces} onPick={props.onScope} onAdd={props.onAddFolder} />
          {agentPicker()}
        </div>
      </Show>

      <div class="start-box">
        <StartField
          text={text()}
          placeholder={copy.placeholder}
          attachments={attached()}
          onText={setText}
          onCursor={setCursor}
          onSubmit={() => void submit()}
          onReady={(api) => (field = api)}
        />

        <Show when={rejected()}>
          <p class="start-error" role="alert">
            {rejected()}
          </p>
        </Show>

        <Show when={props.sendBlocked}>
          <p class="start-blocked" role="status">
            {props.sendBlockedReason ?? "This agent is working. Sending is disabled until it finishes."}
          </p>
        </Show>

        <StartBar
          agent={props.variant === "chat" ? agentPicker() : undefined}
          text={text()}
          busy={props.busy}
          sendBlocked={props.sendBlocked}
          model={model()}
          listing={props.providers}
          loading={props.providersLoading}
          onModel={choice.setPicked}
          variants={choice.variants()}
          variant={choice.variant()}
          onVariant={choice.setVariant}
          onFiles={(list) => void read(list)}
          onDictate={(spoken) => {
            const next = text().trim().length > 0 ? `${text()} ${spoken}` : spoken
            place(next)
          }}
          onStop={props.onStop}
        />
      </div>
    </form>
  )
}

/** Un fichier en `data:` URL — seul accès DOM du module. */