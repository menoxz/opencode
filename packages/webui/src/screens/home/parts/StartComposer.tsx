import { Show, createMemo, createSignal } from "solid-js"
import { Icon } from "../../../ui/icons"
import { Markdown } from "../../../ui/Markdown"
import type { AgentSummary } from "../../../transport/agents"
import type { ProviderListing } from "../../../transport/providers"
import { addAttachments, mimeOf, rejectAttachment, type Attachment } from "../../../domain/attachments"
import { applyMention, filterMentions, mentionState } from "../../../domain/mention"
import { commandMatches, type CommandView } from "../../../transport/commands"
import { AgentPicker } from "./AgentPicker"
import { ModelPicker } from "./ModelPicker"
import { StartFiles } from "./StartFiles"
import { StartSuggest } from "./StartSuggest"

export type StartPayload = {
  text: string
  agent?: string
  model?: { providerID: string; modelID: string }
  attachments: Attachment[]
}

/**
 * `StartComposer` — le champ de départ : écrire, joindre, choisir qui répond, envoyer.
 *
 * Champ arrondi borné par `--start-w` (mesure de lecture, pas pleine largeur) ; envoyer et arrêter au
 * même endroit, le bouton change de nature pendant le tour ; pièces jointes à gauche (glisser, trombone,
 * coller — les trois passent par le même état) ; `@` cite un dossier et `/` lance une commande du
 * harnais, en deux listes séparées pour que la frappe reste non ambiguë ; Write/Preview montre le
 * Markdown tel qu'il sera lu, rendu sans HTML (`ui/Markdown.tsx`).
 */
export function StartComposer(props: {
  agents: AgentSummary[]
  providers?: ProviderListing
  providersLoading?: boolean
  commands: CommandView[]
  folders: Array<{ name: string; path: string }>
  busy?: boolean
  onSend: (payload: StartPayload) => void | Promise<void>
  /**
   * Facultatif : à l'accueil, aucune session ne tourne, donc il n'y a rien à arrêter. Le bouton
   * n'existe que si `busy` est vrai, et `busy` ne l'est jamais sans session. Un rappel vide obligatoire
   * aurait été un bouchon.
   */
  onStop?: () => void
}) {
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
    const before = text().slice(0, cursor())
    const match = /(?:^|\s)\/([\w-]*)$/.exec(before)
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

  const applyFolder = (path: string) => {
    const state = mention()
    if (!state) return
    const next = applyMention(text(), state, path)
    setText(next)
    queueMicrotask(() => {
      field?.focus()
      field?.setSelectionRange(next.length, next.length)
      setCursor(next.length)
    })
  }

  const applyCommand = (name: string) => {
    const next = text().replace(/(?:^|\s)\/[\w-]*$/, (match) => `${match.startsWith(" ") ? " " : ""}/${name} `)
    setText(next)
    queueMicrotask(() => {
      field?.focus()
      field?.setSelectionRange(next.length, next.length)
      setCursor(next.length)
    })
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
        onFolder={(path) => applyFolder(path)}
        onCommand={(name) => applyCommand(name)}
      />

      <div class="start-box" classList={{ "is-preview": preview() }}>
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
            placeholder="Ask anything — @ for a folder, / for a command"
            value={text()}
            onInput={(event) => {
              setText(event.currentTarget.value)
              setCursor(event.currentTarget.selectionStart ?? 0)
            }}
            onClick={(event) => setCursor(event.currentTarget.selectionStart ?? 0)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey && !event.metaKey) {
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
            class="start-icon"
            type="button"
            aria-label="Attach files"
            title="Attach files"
            onClick={() => picker?.click()}
          >
            <Icon name="paperclip" size={16} />
          </button>

          <AgentPicker agents={props.agents} agent={agent()} onAgent={setAgent} />

          <div class="start-bar-right">
            <button
              class="start-mode"
              type="button"
              aria-pressed={preview() ? "true" : "false"}
              onClick={() => setPreview((current) => !current)}
            >
              {preview() ? "Write" : "Preview"}
            </button>
            <ModelPicker
              listing={props.providers}
              loading={props.providersLoading}
              value={model()}
              onModel={setModel}
            />
            <Show
              when={props.busy}
              fallback={
                <button class="start-send" type="submit" aria-label="Send" disabled={text().trim().length === 0}>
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

/** Un fichier en `data:` URL. Seul accès DOM de ce module. */
function dataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error(`Could not read ${file.name}`))
    reader.readAsDataURL(file)
  })
}
