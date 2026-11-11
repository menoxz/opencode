import { For, Show, createEffect, createMemo, createSignal } from "solid-js"
import { Icon } from "../icons"
import { SearchField } from "./SearchField"
import { usePopover } from "../popover"
import type { ProviderListing } from "../../transport/providers"
import type { ModelChoice } from "../../transport/config"

/**
 * `ModelPicker` — choisir le modèle, groupé par fournisseur, avec recherche.
 *
 * Le serveur expose 234 fournisseurs ; 8 sont connectés (relevé `GET /provider` du 2026-11-04). Seuls
 * ceux-là sont proposés : choisir un fournisseur sans clé produit une erreur au premier message, donc ce
 * n'est pas un choix.
 *
 * Deux décisions, dont une corrigée le 2026-11-04 :
 *  - **Aucune entrée « défaut » dans la liste.** Un modèle par défaut n'est pas un choix : il est déjà
 *    celui de l'agent, et la pastille l'affiche. La première ligne du menu, qui portait un badge
 *    `default`, ressemblait à un modèle sans en être un et se lisait comme une seconde ligne de la
 *    pastille. Le menu ne contient donc que des modèles réels.
 *  - **Le menu s'ouvre sur le modèle déjà sélectionné.** Avec 8 fournisseurs et leurs dizaines de
 *    modèles, la liste s'ouvrait toujours en haut : il fallait défiler pour retrouver ce qui était coché.
 *    À l'ouverture, l'entrée active est centrée dans la liste.
 */
export function ModelPicker(props: {
  listing?: ProviderListing
  loading?: boolean
  /** Le modèle qui répondra — le choix de l'utilisateur, celui de l'agent, ou celui du serveur. */
  value?: ModelChoice
  onModel: (value: ModelChoice) => void
}) {
  const { open, setOpen, ref: popoverRef } = usePopover()
  const [query, setQuery] = createSignal("")
  let list: HTMLDivElement | undefined

  const groups = createMemo(() => {
    const providers = props.listing?.providers ?? []
    const needle = query().trim().toLowerCase()
    if (needle.length === 0) return providers
    return providers
      .map((provider) => ({
        ...provider,
        models: provider.models.filter(
          (model) =>
            model.name.toLowerCase().includes(needle) ||
            model.id.toLowerCase().includes(needle) ||
            provider.name.toLowerCase().includes(needle),
        ),
      }))
      .filter((provider) => provider.models.length > 0)
  })

  /**
   * Le label nomme **le fournisseur et le modèle** (demande du 2026-11-11).
   *
   * Défaut constaté : la liste montrait « DeepSeek V4.1 Flash » **trois fois** — trois fournisseurs
   * différents, même nom de modèle — et la pastille ne disait pas lequel répondrait. Choisir le bon
   * était une devinette, et un mauvais choix ne se voyait qu'à l'erreur du premier message.
   */
  const label = () => {
    const current = props.value
    if (current) {
      const provider = props.listing?.providers.find((entry) => entry.id === current.providerID)
      const model = provider?.models.find((entry) => entry.id === current.modelID)
      if (model) return `${provider?.name ?? current.providerID} · ${model.name}`
      return `${current.providerID} · ${current.modelID}`
    }
    // Jamais « Server default » (demande du 2026-11-11) : la pastille ne nomme que des modèles réels.
    // `choice.ts` garantit qu'il y en a un dès que la liste est chargée ; ce texte ne couvre donc que
    // le chargement, et il le dit au lieu de laisser croire à un réglage.
    return "Loading models…"
  }

  const choose = (providerID: string, modelID: string) => {
    props.onModel({ providerID, modelID })
    setOpen(false)
    setQuery("")
  }

  /** À l'ouverture, centre l'entrée active. */
  createEffect(() => {
    if (!open()) return
    queueMicrotask(() => {
      const target = list?.querySelector<HTMLElement>('[aria-selected="true"]')
      target?.scrollIntoView({ block: "center" })
    })
  })

  return (
    <div class="start-picker start-picker-model" ref={popoverRef}>
      <button
        class="start-chip start-chip-quiet"
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open() ? "true" : "false"}
        onClick={() => setOpen((current) => !current)}
      >
        <span class="start-chip-label">{label()}</span>
        <Icon name="caret" />
      </button>

      <Show when={open()}>
        <div class="start-menu start-menu-model" role="dialog" aria-label="Choose a model">
          <SearchField
            value={query()}
            onValue={setQuery}
            placeholder="Search models or providers"
            label="Search models"
            onEscape={() => setOpen(false)}
          />
          <div class="start-list start-list-model" role="listbox" aria-label="Models" ref={list}>
            <For each={groups()}>
              {(provider) => (
                <>
                  <p class="start-group">{provider.name}</p>
                  <For each={provider.models}>
                    {(model) => (
                      <button
                        class="start-option start-option-model"
                        classList={{
                          "is-picked":
                            props.value?.providerID === provider.id && props.value?.modelID === model.id,
                        }}
                        type="button"
                        role="option"
                        aria-selected={
                          props.value?.providerID === provider.id && props.value?.modelID === model.id
                            ? "true"
                            : "false"
                        }
                        onClick={() => choose(provider.id, model.id)}
                      >
                        {/* Le fournisseur **en tête**, comme demandé le 2026-11-11 (« Provider + nom du
                            modèle ») : deux fournisseurs portent le même nom de modèle, et l'en-tête de
                            groupe sort du champ dès qu'on défile ou qu'on cherche. */}
                        <span class="start-option-provider">{provider.name} ·</span>
                        <span class="start-option-name">{model.name}</span>
                      </button>
                    )}
                  </For>
                </>
              )}
            </For>
            <Show when={groups().length === 0}>
              <p class="start-empty">
                {props.loading ? "Loading models…" : `No model matches “${query()}”`}
              </p>
            </Show>
          </div>
        </div>
      </Show>
    </div>
  )
}
