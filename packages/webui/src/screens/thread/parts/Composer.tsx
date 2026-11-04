import { Show, createSignal, onMount } from "solid-js"
import { Button } from "../../../ui/button"
import { Icon } from "../../../ui/icons"
import { Tooltip } from "../../../ui/Tooltip"
import type { AgentSummary } from "../../../transport/agents"
import type { Attachment } from "../../../domain/attachments"
import { applyMention, filterMentions, mentionState, type MentionState } from "../../../domain/mention"
import { streamCopy, threadCopy } from "../model"
import { ComposerAgents } from "./ComposerAgents"
import { ComposerFiles } from "./ComposerFiles"
import { ComposerMentions } from "./ComposerMentions"
import { createAttachments } from "../composer-attach"

/**
 * `Composer` — la saisie d'un message : texte, fichiers, agents.
 *
 * Ce qui est décidé ici, et chaque décision vient d'une contrainte réelle :
 *
 * 1. **Entrée envoie, Maj+Entrée va à la ligne** — sauf quand la liste de `@`-mentions est ouverte : là,
 *    Entrée choisit une entrée. Deux actions pour une touche exigent de savoir laquelle s'applique ;
 *    c'est l'état de la liste qui le dit, et la liste est visible.
 * 2. **Le dépôt de fichiers fonctionne par glisser, par trombone et par collage.** Coller une capture est
 *    le geste le plus courant après le glisser-déposer : sans ça, on croit l'avoir envoyée.
 * 3. **Un brouillon survit à un échec** : on ne vide qu'après un envoi accepté.
 * 4. **« Stop » remplace « Send »** pendant un tour : deux actions ne peuvent pas être vraies en même
 *    temps, et un bouton grisé pendant qu'on attend est une raison de fermer l'onglet.
 * 5. **Le champ reste actif pendant un tour** (règle commune aux composeurs d'agents relevés) : on peut
 *    préparer le message suivant, il partira après l'arrêt.
 *
 * **Pas de sélecteur de modèle** : `GET /config/providers` rend les clés d'API des fournisseurs en clair
 * (605 602 octets, mesuré le 2026-11-03). Le corps du prompt accepte `agent`, donc l'agent se choisit et
 * le modèle reste au serveur.
 */
export function Composer(props: {
  disabled?: boolean
  busy?: boolean
  agents: AgentSummary[]
  agent?: string
  onAgent: (name: string | undefined) => void
  /** Charge les entrées du dossier pour la complétion `@`. Appelé une fois, à la première mention. */
  loadMentions?: () => Promise<Array<{ name: string; path: string }>>
  onSend: (text: string, attachments: Attachment[]) => boolean | Promise<boolean>
  onStop: () => void
}) {
  const copy = threadCopy()
  const live = streamCopy()

  const attachments = createAttachments()
  const [value, setValue] = createSignal("")
  const [sending, setSending] = createSignal(false)
  const [entries, setEntries] = createSignal<Array<{ name: string; path: string }>>([])
  const [mention, setMention] = createSignal<MentionState>()
  const [cursor, setCursor] = createSignal(0)

  let input: HTMLTextAreaElement | undefined
  let picker: HTMLInputElement | undefined
  let loaded = false

  const candidates = () => {
    const state = mention()
    return state ? filterMentions(entries(), state.query) : []
  }

  const ensureEntries = async () => {
    if (loaded || !props.loadMentions) return
    loaded = true
    try {
      setEntries(await props.loadMentions())
    } catch {
      // Une complétion indisponible n'empêche pas d'écrire : on n'affiche simplement aucune entrée.
      setEntries([])
    }
  }

  const refreshMention = (text: string, caret: number) => {
    const state = mentionState(text.slice(0, caret))
    setMention(state)
    setCursor(0)
    if (state) void ensureEntries()
  }

  const submit = async () => {
    const text = value().trim()
    if ((!text && attachments.files().length === 0) || props.disabled || sending()) return
    setSending(true)
    try {
      const accepted = await props.onSend(text, attachments.files())
      if (accepted) {
        setValue("")
        attachments.clear()
        setMention()
      }
    } finally {
      setSending(false)
    }
  }

  const choose = (path: string) => {
    const state = mention()
    if (!state) return
    const next = applyMention(value(), state, path)
    setValue(next)
    setMention()
    queueMicrotask(() => {
      input?.focus()
      input?.setSelectionRange(next.length, next.length)
    })
  }

  onMount(() => {
    input?.addEventListener("paste", (event) => {
      const files = event.clipboardData?.files
      if (!files || files.length === 0) return
      event.preventDefault()
      void attachments.read(files)
    })
  })

  return (
    <form
      class="composer"
      onSubmit={(event) => {
        event.preventDefault()
        void submit()
      }}
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        event.preventDefault()
        if (event.dataTransfer?.files?.length) void attachments.read(event.dataTransfer.files)
      }}
    >
      <ComposerAgents agents={props.agents} agent={props.agent} onAgent={props.onAgent} />

      <ComposerMentions
        entries={candidates()}
        cursor={cursor()}
        onHover={(index) => setCursor(index)}
        onChoose={(path) => choose(path)}
      />

      <ComposerFiles files={attachments.files()} onRemove={(name) => attachments.remove(name)} />

      <textarea
        ref={input}
        class="composer-input"
        aria-label="Message"
        placeholder={copy.placeholder}
        rows={2}
        value={value()}
        disabled={props.disabled}
        onInput={(event) => {
          setValue(event.currentTarget.value)
          refreshMention(event.currentTarget.value, event.currentTarget.selectionStart ?? 0)
        }}
        onKeyDown={(event) => {
          const list = candidates()
          if (list.length > 0) {
            if (event.key === "ArrowDown") {
              event.preventDefault()
              setCursor((current) => (current + 1) % list.length)
              return
            }
            if (event.key === "ArrowUp") {
              event.preventDefault()
              setCursor((current) => (current - 1 + list.length) % list.length)
              return
            }
            if (event.key === "Enter" || event.key === "Tab") {
              event.preventDefault()
              choose(list[Math.min(cursor(), list.length - 1)].path)
              return
            }
            if (event.key === "Escape") {
              event.preventDefault()
              setMention()
              return
            }
          }
          if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault()
            void submit()
          }
        }}
      />

      <Show when={attachments.rejected()}>
        <p class="composer-error" role="alert">
          {attachments.rejected()}
        </p>
      </Show>

      <div class="composer-actions">
        <input
          ref={picker}
          class="composer-picker"
          type="file"
          multiple
          tabIndex={-1}
          aria-hidden="true"
          onChange={(event) => {
            const files = event.currentTarget.files
            if (files) void attachments.read(files)
            event.currentTarget.value = ""
          }}
        />
        <Tooltip label={copy.attach} side="bottom">
          <button class="composer-attach" type="button" aria-label={copy.attach} onClick={() => picker?.click()}>
            <Icon name="paperclip" size={16} />
          </button>
        </Tooltip>

        <Show when={sending()}>
          <span class="composer-note">{copy.sending}</span>
        </Show>

        <Show
          when={props.busy}
          fallback={
            <Button
              type="submit"
              icon={<Icon name="send" />}
              disabled={props.disabled || sending() || (value().trim().length === 0 && attachments.files().length === 0)}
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
