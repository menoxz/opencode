import { For, Show, createMemo, createSignal } from "solid-js"
import { Icon } from "../../../ui/icons"
import { SearchField } from "./SearchField"
import { usePopover } from "../../../ui/popover"
import type { ProviderListing } from "../../../transport/providers"

/**
 * `ModelPicker` — choisir le modèle, **groupé par fournisseur**, avec recherche.
 *
 * Le serveur expose 234 fournisseurs ; 8 sont connectés (relevé `GET /provider` du 2026-11-04). Seuls
 * ceux-là sont proposés : choisir un fournisseur sans clé produit une erreur au premier message, donc ce
 * n'est pas un choix. La liste montre le fournisseur comme en-tête et ses modèles dessous — c'est la
 * seule hiérarchie qui existe réellement dans les données.
 *
 * Le choix est **facultatif** : sans sélection, le serveur applique son modèle par défaut pour l'agent.
 * Le bouton affiche donc « Default model » tant que rien n'est choisi, et le modèle par défaut du
 * fournisseur est rappelé à côté de son nom (`fallback`) pour ne pas laisser croire qu'il n'y en a pas.
 */
export function ModelPicker(props: {
  listing?: ProviderListing
  loading?: boolean
  value?: { providerID: string; modelID: string }
  onModel: (value: { providerID: string; modelID: string } | undefined) => void
}) {
  const { open, setOpen, ref: popoverRef } = usePopover()
  const [query, setQuery] = createSignal("")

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

  const label = () => {
    const current = props.value
    if (!current) return "Default model"
    if (props.loading) return "Loading models…"
    const provider = props.listing?.providers.find((entry) => entry.id === current.providerID)
    const model = provider?.models.find((entry) => entry.id === current.modelID)
    return model?.name ?? current.modelID
  }

  const choose = (providerID: string, modelID: string) => {
    props.onModel({ providerID, modelID })
    setOpen(false)
    setQuery("")
  }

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
        <Icon name="caret" />
      </button>

      <Show when={open()}>
        <div class="start-menu start-menu-model" role="dialog" aria-label="Choose a model">
          <SearchField             value={query()}             onValue={setQuery}             placeholder="Search models or providers"             label="Search models"             onEscape={() => setOpen(false)}           />
          <div class="start-list start-list-model" role="listbox" aria-label="Models">
            <button
              class="start-option"
              classList={{ "is-picked": props.value === undefined }}
              type="button"
              role="option"
              aria-selected={props.value === undefined ? "true" : "false"}
              onClick={() => {
                props.onModel(undefined)
                setOpen(false)
              }}
            >
              <span class="start-option-name">Default model</span>
              <span class="start-option-detail">chosen by the server</span>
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
                        <span class="start-option-name">{model.name}</span>
                        <Show when={props.listing?.fallback[provider.id] === model.id}>
                          <span class="start-option-detail">default</span>
                        </Show>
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
