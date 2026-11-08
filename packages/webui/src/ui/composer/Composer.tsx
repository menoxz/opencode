import { Show, createMemo, createSignal, onCleanup, onMount } from "solid-js"
import type { AgentSummary } from "../../transport/agents"
import type { ProviderListing } from "../../transport/providers"
import type { ModelChoice } from "../../transport/config"
import { citedAttachments, type Attachment } from "../../domain/attachments"
import { readAttachments, mergeAttachments } from "./files"
import { NO_RECALL, newer, older, type RecallState } from "./history"
import { applyMention, filterMentions, mentionState } from "../../domain/mention"
import { commandGroups, commandMatches, type CommandView } from "../../transport/commands"
import { welcomeCopy } from "./copy"
import { AgentPicker } from "./AgentPicker"
import { defaultAgentModel } from "./defaults"
import { StartBar } from "./StartBar"
import { StartField, type StartFieldApi } from "./StartField"
import { StartSuggest } from "./StartSuggest"
import { WorkspacePicker } from "./WorkspacePicker"

export type StartPayload = {
  text: string
  agent?: string
  model?: { providerID: string; modelID: string }
  attachments: Attachment[]
}

/**
 * StartComposer — contexte, saisie, pièces jointes, envoi, dans **un seul cadre** : pastilles
 * au-dessus (workspace, agent), puis le champ et sa barre (+, modèle, micro, envoi rond).
 */
export function Composer(props: {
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
  /** Les prompts déjà envoyés dans cette session, du plus ancien au plus récent : `↑` les remonte. */
  history?: readonly string[]
  /** `mode` : `queue` met en file pendant une exécution, `steer` entre dans le tour en cours. */
  onSend: (payload: StartPayload, mode?: "queue" | "steer") => void | Promise<void>
  onStop?: () => void
}) {
  const copy = welcomeCopy()
  const [text, setText] = createSignal("")
  /** Rappel de l'historique : `-1` tant qu'on écrit du neuf (voir `history.ts`). */
  const [recall, setRecall] = createSignal<RecallState>(NO_RECALL)
  const [agent, setAgent] = createSignal<string>()
  const [picked, setPicked] = createSignal<ModelChoice>()
  // Choix explicite, sinon le modèle de l'agent choisi, sinon celui du serveur : les trois viennent du
  // serveur, donc la pastille ne montre jamais « défaut ».
  const model = createMemo(() => {
    const explicit = picked()
    if (explicit) return explicit
    const name = agent()
    if (name) {
      const chosen = props.agents.find((entry) => entry.name === name)
      if (chosen?.model) return chosen.model
    }
    // Repli : le modèle de l'agent par défaut — la pastille nomme donc toujours un modèle réel.
    return props.defaultModel ?? defaultAgentModel(props.agents)
  })
  const [attached, setAttached] = createSignal<Attachment[]>([])
  // Le jeton `[[nom]]` dans le texte est la seule source de vérité : l'effacer retire la pièce jointe.
  const files = createMemo(() => citedAttachments(text(), attached()))
  const [rejected, setRejected] = createSignal<string>()
  const [cursor, setCursor] = createSignal(0)
  // Position où le panneau `@`/`/` a été congédié : le panneau est **dérivé** du texte, donc retenir
  // cette position le garde fermé jusqu'à la frappe suivante au lieu de le rouvrir au clic ailleurs.
  const [dismissedAt, setDismissedAt] = createSignal<number>()
  const suggestClosed = () => dismissedAt() === cursor()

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

  const mention = createMemo(() => mentionState(text().slice(0, cursor())))
  const slash = createMemo(() => {
    const match = /(?:^|\s)\/([\w-]*)$/.exec(text().slice(0, cursor()))
    return match ? match[1] : undefined
  })
  /**
   * Le déclencheur `@` propose **les dossiers et les fichiers** du dossier de travail, chacun dans sa
   * section et avec son icône (demande du 2026-11-04). Le serveur les donne déjà typés
   * (`GET /file?path=` → 436 nœuds typés, mesuré), donc rien n'est deviné à partir de l'extension.
   */
  const mentionMatches = createMemo(() => {
    if (suggestClosed()) return []
    const state = mention()
    return state ? filterMentions(props.folders, state.query, 24) : []
  })
  const folderMatches = createMemo(() => mentionMatches().filter((entry) => entry.kind === "directory"))
  const fileMatches = createMemo(() => mentionMatches().filter((entry) => entry.kind === "file"))
  const commandMatchesList = createMemo(() => {
    const query = slash()
    // **Aucun plafond ici.** La liste était coupée à 12 entrées *avant* le regroupement : sur les 209
    // du serveur (12 commandes + 197 skills), il n'en restait que 12 par ordre alphabétique, d'où un
    // en-tête « Commands 1 » mensonger (constaté le 2026-11-04). La liste défile (`max-height` +
    // `overflow-y` sur `.start-suggest`), donc elle peut porter les 209 sans rien perdre.
    return query === undefined || suggestClosed() ? [] : commandMatches(props.commands, query)
  })

  const read = (list: FileList | File[]) =>
    readAttachments(list, {
      reject: setRejected,
      accept: (accepted) => setAttached((current) => mergeAttachments(current, accepted)),
      insert: (accepted) => field?.insert(accepted),
    })

  // Entrée **met en file** pendant une exécution (`PromptQueue`), `Alt+S` **steer** dans le tour en
  // cours. Le texte n'est vidé qu'après un envoi qui n'a pas jeté.
  const submit = async (mode?: "queue" | "steer") => {
    const trimmed = text().trim()
    if (trimmed.length === 0) return
    await props.onSend({ text: trimmed, agent: agent(), model: model(), attachments: files() }, mode)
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
        setPicked(undefined)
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

        <StartBar
          agent={props.variant === "chat" ? agentPicker() : undefined}
          text={text()}
          busy={props.busy}
          model={model()}
          listing={props.providers}
          loading={props.providersLoading}
          onModel={setPicked}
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