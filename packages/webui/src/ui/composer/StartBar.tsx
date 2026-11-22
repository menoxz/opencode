import { Show, type JSX } from "solid-js"
import { Icon } from "../icons"
import type { ProviderListing } from "../../transport/providers"
import type { ModelChoice } from "../../transport/config"
import { MicButton } from "./MicButton"
import { ModelPicker } from "./ModelPicker"
import { VariantPicker } from "./VariantPicker"

/**
 * `StartBar` — la barre d'actions sous le champ : joindre, modèle, dictée, envoyer ou arrêter.
 *
 * Extraite de `StartComposer` le 2026-11-04, quand celui-ci a atteint 280 lignes : la règle du paquet
 * est qu'un fichier qui touche le plafond se coupe, il ne grandit pas. La coupe suit la seule frontière
 * nette du compositeur — ce qui agit sur l'envoi d'un côté, ce qui le compose de l'autre.
 */
export function StartBar(props: {
  /** Le selecteur d agent, quand la variante le place dans la barre (fil). */
  agent?: JSX.Element
  text: string
  busy?: boolean
  /** Envoi refusé : le bouton reste visible mais inerte, et `Composer` dit pourquoi près de la saisie. */
  sendBlocked?: boolean
  /** Le modèle qui répondra : choix explicite, modèle de l'agent, ou défaut du serveur. */
  model?: ModelChoice
  listing?: ProviderListing
  loading?: boolean
  onModel: (value: ModelChoice) => void
  /** Les variantes de raisonnement du modèle courant (`default` en tête) et celle qui s'applique. */
  variants: string[]
  variant: string
  onVariant: (variant: string) => void
  onFiles: (files: FileList) => void
  onDictate: (spoken: string) => void
  onStop?: () => void
}) {
  let picker: HTMLInputElement | undefined

  /**
   * Ouvrir le sélecteur de fichiers. `showPicker()` d'abord : c'est l'API prévue pour ça, elle ouvre le
   * dialogue ancré à l'input et au premier plan. `click()` sur un input réduit à un pixel reste le
   * repli — et c'est cette forme qui rendait le bouton « + » inerte tant que l'input était en
   * `display: none` (rect 0×0, mesuré le 2026-11-04).
   */
  const openPicker = () => {
    if (!picker) return
    if (typeof picker.showPicker === "function") {
      try {
        picker.showPicker()
        return
      } catch {
        // Pas d'activation utilisateur ou API refusée : on retombe sur le clic classique.
      }
    }
    picker.click()
  }

  return (
    <div class="start-bar">
      <input
        ref={picker}
        id="start-file-input"
        class="start-picker-input"
        type="file"
        multiple
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          const list = event.currentTarget.files
          if (list) props.onFiles(list)
          // Remise à zéro différée : vider `value` tout de suite vide aussi la `FileList` en cours de
          // lecture (elle est vivante), donc la pièce jointe pouvait se perdre avant d'être lue.
          setTimeout(() => {
            event.currentTarget.value = ""
          }, 0)
        }}
      />
      {/* Un `label` associé à l'input : c'est le seul chemin d'ouverture garanti par le navigateur,
          sans passer par `click()` ni `showPicker()`. Le bouton n'était qu'un `button` qui appelait
          l'input — et un input masqué en `display: none` n'ouvrait rien (mesuré le 2026-11-04). */}
      <label
        class="start-plus"
        for="start-file-input"
        role="button"
        tabIndex={0}
        aria-label="Attach files"
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault()
            openPicker()
          }
        }}
      >
        <Icon name="plus" />
      </label>

      {props.agent}

      <div class="start-bar-right">
        <VariantPicker options={props.variants} value={props.variant} onVariant={props.onVariant} />
        <ModelPicker
          listing={props.listing}
          loading={props.loading}
          value={props.model}
          onModel={props.onModel}
        />
        <MicButton onText={props.onDictate} />
        {/* Les deux actions coexistent pendant un tour : arrêter, et voir que l'envoi est refusé.
            Avant, le bouton d'envoi disparaissait — l'utilisateur ne pouvait pas distinguer « en file »
            de « désactivé », et le refus de `Q2=b` n'avait aucun endroit où se lire. */}
        <button
          class="start-send"
          type="submit"
          aria-label="Send"
          disabled={props.sendBlocked || props.text.trim().length === 0}
        >
          <Icon name="send" />
        </button>
        <Show when={props.busy}>
          <button class="start-send" type="button" aria-label="Stop" onClick={() => props.onStop?.()}>
            <Icon name="stop" />
          </button>
        </Show>
      </div>
    </div>
  )
}
