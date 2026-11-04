import { Show } from "solid-js"
import { Icon } from "../../../ui/icons"
import type { ProviderListing } from "../../../transport/providers"
import type { ModelChoice } from "../../../transport/config"
import type { Attachment } from "../../../domain/attachments"
import { MicButton } from "./MicButton"
import { ModelPicker } from "./ModelPicker"
import { StartFiles } from "./StartFiles"

/**
 * `StartBar` — la barre d'actions sous le champ : joindre, modèle, dictée, envoyer ou arrêter.
 *
 * Extraite de `StartComposer` le 2026-11-04, quand celui-ci a atteint 280 lignes : la règle du paquet
 * est qu'un fichier qui touche le plafond se coupe, il ne grandit pas. La coupe suit la seule frontière
 * nette du compositeur — ce qui agit sur l'envoi d'un côté, ce qui le compose de l'autre.
 */
export function StartBar(props: {
  text: string
  /** Les pièces jointes déjà retenues : elles tiennent dans la barre, en pastilles de 24 px. */
  files?: Attachment[]
  onRemoveFile?: (name: string) => void
  busy?: boolean
  /** Le modèle qui répondra : choix explicite, modèle de l'agent, ou défaut du serveur. */
  model?: ModelChoice
  listing?: ProviderListing
  loading?: boolean
  onModel: (value: ModelChoice) => void
  onFiles: (files: FileList) => void
  onDictate: (spoken: string) => void
  onStop?: () => void
}) {
  let picker: HTMLInputElement | undefined

  return (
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
          if (list) props.onFiles(list)
          event.currentTarget.value = ""
        }}
      />
      <button class="start-plus" type="button" aria-label="Attach files" onClick={() => picker?.click()}>
        <span aria-hidden="true">+</span>
      </button>

      <StartFiles files={props.files ?? []} onRemove={(name) => props.onRemoveFile?.(name)} />

      <div class="start-bar-right">
        <ModelPicker
          listing={props.listing}
          loading={props.loading}
          value={props.model}
          onModel={props.onModel}
        />
        <MicButton onText={props.onDictate} />
        <Show
          when={props.busy}
          fallback={
            <button class="start-send" type="submit" aria-label="Send" disabled={props.text.trim().length === 0}>
              <Icon name="send" />
            </button>
          }
        >
          <button class="start-send" type="button" aria-label="Stop" onClick={() => props.onStop?.()}>
            <Icon name="stop" />
          </button>
        </Show>
      </div>
    </div>
  )
}
