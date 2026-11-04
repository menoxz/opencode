import { Show, createMemo, createSignal } from "solid-js"
import { Markdown } from "../../../ui/Markdown"
import type { AgentSummary } from "../../../transport/agents"
import type { ProviderListing } from "../../../transport/providers"
import type { ModelChoice } from "../../../transport/config"
import { addAttachments, citedAttachments, insertTokens, mimeOf, rejectAttachment, type Attachment } from "../../../domain/attachments"
import { applyMention, filterMentions, mentionState } from "../../../domain/mention"
import { commandGroups, commandMatches, type CommandView } from "../../../transport/commands"
import { welcomeCopy } from "../model"
import { AgentPicker } from "./AgentPicker"
import { StartBar } from "./StartBar"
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
export function StartComposer(props: {
  agents: AgentSummary[]
  providers?: ProviderListing
  providersLoading?: boolean
  /** Le modèle que le serveur applique si ni l'utilisateur ni l'agent n'en imposent un (`/config`). */
  defaultModel?: ModelChoice
  commands: CommandView[]
  folders: Array<{ name: string; path: string }>
  workspaces: Array<{ name: string; path: string }>
  scope?: string
  onScope: (path: string | undefined) => void
  /** Ouvre le parcours d'ajout d'un dossier aux espaces de travail. */
  onAddFolder?: () => void
  busy?: boolean
  onSend: (payload: StartPayload) => void | Promise<void>
  onStop?: () => void
}) {
  const copy = welcomeCopy()
  const [text, setText] = createSignal("")
  const [agent, setAgent] = createSignal<string>()
  const [picked, setPicked] = createSignal<ModelChoice>()
  /**
   * Le modèle qui répondra : le choix explicite s'il existe, sinon celui de l'agent choisi, sinon celui
   * du serveur. Changer d'agent efface le choix explicite — c'est ce qui fait qu'on « prend le modèle de
   * l'agent » sans avoir à le choisir. Les trois valeurs viennent du serveur (`/agent` porte `model`,
   * `/config` porte le modèle global), donc la pastille n'a jamais à afficher « défaut ».
   */
  const model = createMemo(() => {
    const explicit = picked()
    if (explicit) return explicit
    const name = agent()
    if (name) {
      const chosen = props.agents.find((entry) => entry.name === name)
      if (chosen?.model) return chosen.model
    }
    return props.defaultModel
  })
  const [attached, setAttached] = createSignal<Attachment[]>([])
  /**
   * Les pièces jointes **encore citées dans le texte** : le jeton `[[nom]]` est la seule source de
   * vérité. Effacer le jeton retire la pièce jointe de l'envoi — sinon le message partirait avec un
   * fichier qu'il ne mentionne plus.
   */
  const files = createMemo(() => citedAttachments(text(), attached()))
  const [rejected, setRejected] = createSignal<string>()
  // Le champ s affiche en rendu par defaut : on relit ce qu on a ecrit avant de l envoyer.
  const [preview, setPreview] = createSignal(true)
  const [cursor, setCursor] = createSignal(0)

  let field: HTMLTextAreaElement | undefined

  const mention = createMemo(() => mentionState(text().slice(0, cursor())))
  const slash = createMemo(() => {
    const match = /(?:^|\s)\/([\w-]*)$/.exec(text().slice(0, cursor()))
    return match ? match[1] : undefined
  })
  const folderMatches = createMemo(() => {
    const state = mention()
    return state ? filterMentions(props.folders, state.query).slice(0, 6) : []
  })
  const commandMatchesList = createMemo(() => {
    const query = slash()
    return query === undefined ? [] : commandMatches(props.commands, query).slice(0, 12)
  })

  const read = async (list: FileList | File[]) => {
    setRejected()
    const accepted: Attachment[] = []
    for (const file of Array.from(list)) {
      const reason = rejectAttachment({ name: file.name, size: file.size })
      if (reason) {
        setRejected(reason)
        continue
      }
      accepted.push({ name: file.name, mime: mimeOf(file.name, file.type), size: file.size, url: await dataUrl(file) })
    }
    if (accepted.length === 0) return
    setAttached((current) => addAttachments(current, accepted))
    /**
     * Le jeton s'insère **là où l'on écrit** : la pièce jointe fait partie du message, elle se déplace
     * avec le texte et disparaît si on l'efface. C'est ce qui fait qu'elle ne décale plus rien autour
     * d'elle et qu'elle part avec le prompt au lieu de vivre dans une barre à côté.
     */
    const inserted = insertTokens(text(), cursor(), accepted.map((file) => file.name))
    setText(inserted.text)
    setCursor(inserted.cursor)
    queueMicrotask(() => {
      field?.focus()
      field?.setSelectionRange(inserted.cursor, inserted.cursor)
    })
  }

  const submit = async () => {
    const trimmed = text().trim()
    if (trimmed.length === 0 || props.busy) return
    await props.onSend({ text: trimmed, agent: agent(), model: model(), attachments: files() })
    setText("")
    setAttached([])
    setPreview(false)
  }
  /** Insère la complétion et remet le curseur après elle : sans ça, la frappe suivante part au début. */
  const place = (next: string) => {
    setText(next)
    queueMicrotask(() => {
      field?.focus()
      field?.setSelectionRange(next.length, next.length)
      setCursor(next.length)
    })
  }

  const applyFolder = (path: string) => {
    const state = mention()
    if (state) place(applyMention(text(), state, path))
  }

  const applyCommand = (name: string) => {
    place(text().replace(/(?:^|\s)\/[\w-]*$/, (match) => `${match.startsWith(" ") ? " " : ""}/${name} `))
  }

  return (
    <form
      class="start"
      onSubmit={(event) => {
        event.preventDefault()
        void submit()
      }}
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        event.preventDefault()
        if (event.dataTransfer?.files?.length) void read(event.dataTransfer.files)
      }}
    >
      <StartSuggest
        folders={folderMatches()}
        groups={commandGroups(commandMatchesList())}
        onFolder={applyFolder}
        onCommand={applyCommand}
      />

      <div class="start-tools">
      <WorkspacePicker current={props.scope} options={props.workspaces} onPick={props.onScope} onAdd={props.onAddFolder} />
        <AgentPicker
          agents={props.agents}
          agent={agent()}
          onAgent={(name) => {
            setAgent(name)
            // L'agent apporte son modèle : garder un choix explicite d'un autre agent serait un mensonge.
            setPicked(undefined)
          }}
        />
      </div>

      <div class="start-box">
        <Show
          when={!preview()}
          fallback={
            <div class="start-preview" onClick={() => { setPreview(false); queueMicrotask(() => field?.focus()) }}>
              {/* Un champ vide montre son texte d'invite, comme la zone de saisie qu'il remplace : sans ça l'écran paraissait muet (relevé du 2026-11-04). */}
              <Show
                when={text().trim().length > 0}
                fallback={<p class="start-placeholder">{copy.placeholder}</p>}
              >
                <Markdown text={text()} />
              </Show>
            </div>
          }
        >
          <textarea
            ref={field}
            class="start-input"
            aria-label="Message"
            rows={3}
            placeholder={copy.placeholder}
            value={text()}
            onInput={(event) => {
              setText(event.currentTarget.value)
              setCursor(event.currentTarget.selectionStart ?? 0)
            }}
            onClick={(event) => setCursor(event.currentTarget.selectionStart ?? 0)}
            onBlur={() => { if (text().trim().length > 0) setPreview(true) }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault()
                void submit()
              }
            }}
          />
        </Show>

        <Show when={rejected()}>
          <p class="start-error" role="alert">
            {rejected()}
          </p>
        </Show>

        <StartBar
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
function dataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error(`Could not read ${file.name}`))
    reader.readAsDataURL(file)
  })
}
