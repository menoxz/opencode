import { Show, createMemo, createSignal } from "solid-js"
import { Icon } from "../../../ui/icons"
import { Markdown } from "../../../ui/Markdown"
import type { AgentSummary } from "../../../transport/agents"
import type { ProviderListing } from "../../../transport/providers"
import { addAttachments, mimeOf, rejectAttachment, type Attachment } from "../../../domain/attachments"
import { applyMention, filterMentions, mentionState } from "../../../domain/mention"
import { commandMatches, type CommandView } from "../../../transport/commands"
import { welcomeCopy } from "../model"
import { AgentPicker } from "./AgentPicker"
import { MicButton } from "./MicButton"
import { ModelPicker } from "./ModelPicker"
import { StartFiles } from "./StartFiles"
import { StartSuggest } from "./StartSuggest"
import { WorkspacePicker } from "./WorkspacePicker"

export type StartPayload = {
  text: string
  agent?: string
  model?: { providerID: string; modelID: string }
  attachments: Attachment[]
}

/**
 * `StartComposer` — contexte, saisie, pièces jointes, envoi, dans **un seul cadre**.
 *
 * Pastilles de contexte au-dessus (workspace, agent), puis le champ et sa barre d'actions : `+` pour
 * joindre, modèle et micro à droite, envoi rond au bout. `@` insère un chemin, `/` lance une commande,
 * `Write/Preview` rend le Markdown sans interpréter de HTML (`ui/Markdown.tsx`).
 */
export function StartComposer(props: {
  agents: AgentSummary[]
  providers?: ProviderListing
  providersLoading?: boolean
  commands: CommandView[]
  folders: Array<{ name: string; path: string }>
  workspaces: Array<{ name: string; path: string }>
  scope?: string
  onScope: (path: string | undefined) => void
  busy?: boolean
  onSend: (payload: StartPayload) => void | Promise<void>
  onStop?: () => void
}) {
  const copy = welcomeCopy()
  const [text, setText] = createSignal("")
  const [agent, setAgent] = createSignal<string>()
  const [model, setModel] = createSignal<{ providerID: string; modelID: string }>()
  const [files, setFiles] = createSignal<Attachment[]>([])
  const [rejected, setRejected] = createSignal<string>()
  const [preview, setPreview] = createSignal(false)
  const [cursor, setCursor] = createSignal(0)

  let field: HTMLTextAreaElement | undefined
  let picker: HTMLInputElement | undefined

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
    return query === undefined ? [] : commandMatches(props.commands, query).slice(0, 6)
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
    if (accepted.length > 0) setFiles((current) => addAttachments(current, accepted))
  }

  const submit = async () => {
    const trimmed = text().trim()
    if (trimmed.length === 0 || props.busy) return
    await props.onSend({ text: trimmed, agent: agent(), model: model(), attachments: files() })
    setText("")
    setFiles([])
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
        commands={commandMatchesList()}
        onFolder={applyFolder}
        onCommand={applyCommand}
      />

      <div class="start-tools">
        <WorkspacePicker current={props.scope} options={props.workspaces} onPick={props.onScope} />
        <AgentPicker agents={props.agents} agent={agent()} onAgent={setAgent} />
        <button
          class="start-mode"
          type="button"
          aria-pressed={preview() ? "true" : "false"}
          onClick={() => setPreview((current) => !current)}
        >
          {preview() ? "Write" : "Preview"}
        </button>
      </div>

      <div class="start-box">
        <Show
          when={!preview()}
          fallback={
            <div class="start-preview" onClick={() => setPreview(false)}>
              <Markdown text={text()} />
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
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault()
                void submit()
              }
            }}
          />
        </Show>

        <StartFiles
          files={files()}
          onRemove={(name) => setFiles((current) => current.filter((entry) => entry.name !== name))}
        />

        <Show when={rejected()}>
          <p class="start-error" role="alert">
            {rejected()}
          </p>
        </Show>

        <div class="start-bar">
          <input
            ref={picker}
            class="start-picker-input"
            type="file"
            multiple
            tabIndex={-1}
            aria-hidden="true"
            onChange={(event) => {
              const list = event.currentTarget.files
              if (list) void read(list)
              event.currentTarget.value = ""
            }}
          />
          <button
            class="start-plus"
            type="button"
            aria-label="Attach files"
            title="Attach files"
            onClick={() => picker?.click()}
          >
            <span aria-hidden="true">+</span>
          </button>

          <div class="start-bar-right">
            <ModelPicker listing={props.providers} loading={props.providersLoading} value={model()} onModel={setModel} />
            <MicButton
              onText={(spoken) => {
                const next = text().trim().length > 0 ? `${text()} ${spoken}` : spoken
                place(next)
              }}
            />
            <Show
              when={props.busy}
              fallback={
                <button
                  class="start-send"
                  type="submit"
                  aria-label="Send"
                  disabled={text().trim().length === 0}
                >
                  <Icon name="send" size={16} />
                </button>
              }
            >
              <button class="start-send" type="button" aria-label="Stop" onClick={() => props.onStop?.()}>
                <Icon name="stop" size={16} />
              </button>
            </Show>
          </div>
        </div>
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
