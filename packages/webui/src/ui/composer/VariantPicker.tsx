import { For, Show, createMemo } from "solid-js"
import { Icon } from "../icons"
import { usePopover } from "../popover"
import { DEFAULT_VARIANT, variantLabel } from "./variants"

/**
 * `VariantPicker` — l'effort de raisonnement du modèle courant, à portée de clic à tout moment.
 *
 * Le serveur déclare les variantes par modèle (`default`, `high`, `max`, …) et accepte `variant` dans
 * `PromptInput` ; le TUI l'expose déjà (`ctrl+t`), le webui non — d'où ce sélecteur, demandé le
 * 2026-11-11. Il vit dans la barre du compositeur, donc **aussi bien sur l'accueil que dans un fil** :
 * c'est ce que veut dire « à n'importe quel moment ».
 *
 * Deux décisions :
 *  - **La pastille affiche « Reasoning » quand rien n'est choisi**, pas « défaut » : `default` n'est pas
 *    une variante offerte par le fournisseur, c'est l'absence de choix, et le mot « défaut » à l'écran
 *    se lit comme un réglage subi.
 *  - **Un modèle sans variante garde la pastille, désactivée.** Elle dit qu'il n'y a rien à régler au
 *    lieu de disparaître : un contrôle qui s'évapore laisse croire qu'on l'a perdu.
 */
export function VariantPicker(props: {
  /** Les variantes du modèle courant, `default` en tête. Une seule entrée = aucune variante réelle. */
  options: string[]
  value: string
  onVariant: (variant: string) => void
}) {
  const { open, setOpen, ref: popoverRef } = usePopover()
  const usable = createMemo(() => props.options.length > 1)

  const choose = (variant: string) => {
    props.onVariant(variant)
    setOpen(false)
  }

  return (
    <div class="start-picker start-picker-variant" ref={popoverRef}>
      <button
        class="start-chip start-chip-quiet"
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open() ? "true" : "false"}
        aria-label={usable() ? "Reasoning effort" : "No reasoning variants for this model"}
        disabled={!usable()}
        onClick={() => setOpen((current) => !current)}
      >
        <span class="start-chip-label">{variantLabel(props.value)}</span>
        <Icon name="caret" />
      </button>

      <Show when={open() && usable()}>
        <div class="start-menu start-menu-variant" role="dialog" aria-label="Choose a reasoning variant">
          <div class="start-list" role="listbox" aria-label="Reasoning variants">
            <For each={props.options}>
              {(option) => (
                <button
                  class="start-option"
                  classList={{ "is-picked": option === props.value }}
                  type="button"
                  role="option"
                  aria-selected={option === props.value ? "true" : "false"}
                  onClick={() => choose(option)}
                >
                  <span class="start-option-name">
                    {option === DEFAULT_VARIANT ? "Default effort" : option}
                  </span>
                </button>
              )}
            </For>
          </div>
        </div>
      </Show>
    </div>
  )
}
