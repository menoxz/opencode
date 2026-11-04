import { For, Show, createEffect, createMemo, createSignal } from "solid-js"
import { Icon } from "../../../ui/icons"
import { SearchField } from "./SearchField"
import { usePopover } from "../../../ui/popover"
import type { ProviderListing } from "../../../transport/providers"

/**
 * `ModelPicker` — choisir le modèle, groupé par fournisseur, avec recherche.
 *
 * Le serveur expose 234 fournisseurs ; 8 sont connectés (relevé `GET /provider` du 2026-11-04). Seuls
 * ceux-là sont proposés : choisir un fournisseur sans clé produit une erreur au premier message, donc ce
 * n'est pas un choix.
 *
 * Trois décisions, dont deux viennent d'un défaut constaté le 2026-11-04 :
 *  - **Le menu s'ouvre sur le modèle déjà sélectionné.** Avec 8 fournisseurs et leurs dizaines de
 *    modèles, la liste s'ouvrait toujours en haut : il fallait défiler pour retrouver ce qui était coché.
 *    À l'ouverture, l'entrée active est centrée dans la liste.
 *  - **Le défaut montre son vrai nom.** « Default model » ne dit pas quel modèle répond : la pastille et
 *    la première entrée affichent le nom réel (`deepseek-v4.1-flash`), avec un badge `default` pour
 *    rappeler que le choix n'a pas été fait explicitement.
 *  - **Le choix reste facultatif.** Choisir « no model » n'existe pas : le serveur décide, et
 *    l'interface le dit au lieu de laisser croire à un vide.
 */
export function ModelPicker(props: {
  listing?: ProviderListing
  loading?: boolean
  value?: { providerID: string; modelID: string }
  onModel: (value: { providerID: string; modelID: string } | undefined) => void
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
   * Le modèle que le serveur appliquerait si l'on ne choisissait rien : `fallback` donne
   * `providerID → modelID`, et l'on retrouve son nom dans la liste déjà projetée. Aucun appel réseau
   * supplémentaire — l'information était là, elle n'était simplement pas affichée.
   */
  const defaultModel = createMemo(() => {
    const listing = props.listing
    if (!listing) return undefined
    for (const provider of listing.providers) {
      const modelID = listing.fallback[provider.id]
      if (!modelID) continue
      const model = provider.models.find((entry) => entry.id === modelID)
      if (model) return { providerID: provider.id, modelID: model.id, name: model.name }
      return { providerID: provider.id, modelID, name: modelID }
    }
    return undefined
  })

  const label = () => {
    const current = props.value
    if (current) {
      const provider = props.listing?.providers.find((entry) => entry.id === current.providerID)
      const model = provider?.models.find((entry) => entry.id === current.modelID)
      return model?.name ?? current.modelID
    }
    if (props.loading) return "Loading models…"
    return defaultModel()?.name ?? "Server default"
  }

  const isDefault = () => props.value === undefined

  const choose = (providerID: string, modelID: string) => {
    props.onModel({ providerID, modelID })
    setOpen(false)
    setQuery("")
  }

  /** À l'ouverture, centre l'entrée active — ou l'entrée par défaut quand rien n'est choisi. */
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
        title={label()}
        onClick={() => setOpen((current) => !current)}
      >
        <span class="start-chip-label">{label()}</span>
        <Show when={isDefault()}>
          <span class="start-option-badge">default</span>
        </Show>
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
            <button
              class="start-option"
              classList={{ "is-picked": isDefault() }}
              type="button"
              role="option"
              aria-selected={isDefault() ? "true" : "false"}
              onClick={() => {
                props.onModel(undefined)
                setOpen(false)
              }}
            >
              <span class="start-option-name">
                {defaultModel()?.name ?? "Server default"}
                <span class="start-option-badge">default</span>
              </span>
              <Show when={defaultModel()}>
                <span class="start-option-detail">{defaultModel()?.modelID}</span>
              </Show>
            </button>
            <For each={groups()}>
              {(provider) => (
                <>
                  <p class="start-group">{provider.name}</p>
                  <For each={provider.models}>
                    {(model) => (
                      <button
                        class="start-option"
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
                        <span class="start-option-name">
                          {model.name}
                          <Show when={props.listing?.fallback[provider.id] === model.id}>
                            <span class="start-option-badge">default</span>
                          </Show>
                        </span>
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
