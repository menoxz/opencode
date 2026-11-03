import { For, Show } from "solid-js"
import type { JSX } from "solid-js"
import type { SettingsSection, SettingsSectionKey } from "../../settings"
import { SettingIcon } from "../../icons"
import { Sheet } from "../../ui/sheet"
import { navEntries } from "./model"

/**
 * `Settings` — **assembleur** de l'écran de réglages (ADR-014 §C règle 5).
 *
 * Ce fichier ne rend aucun contenu : il compose. À gauche la navigation, à droite la section active,
 * qui lui est fournie par la coque (le fil connaît les données, pas cet écran). Il ne dessine ni
 * voile, ni tête, ni fermeture : c'est `ui/Sheet` qui les porte, avec le piège de tabulation, `Échap`
 * et le retour de focus que la version précédente n'avait pas.
 *
 * Ce qu'il possède, et qui n'appartient qu'à lui : l'ordre des sections, l'état actif, et les deux
 * bandeaux (succès, erreur) qui disent ce que le serveur a répondu.
 */
export function Settings(props: {
  sections: SettingsSection[]
  active: SettingsSectionKey
  onSelect: (key: SettingsSectionKey) => void
  onClose: () => void
  notice?: string
  error?: string
  busy?: string
  children?: JSX.Element
}) {
  const entries = () => navEntries(props.sections, props.active)

  return (
    <Sheet open title="Settings" size="lg" flush onClose={props.onClose}>
      <div class="settings-layout">
        <nav class="settings-nav" aria-label="Settings sections">
          <For each={entries()}>
            {(entry) => (
              <button
                class="settings-tab"
                classList={{ "is-active": entry.active }}
                title={entry.hint}
                aria-current={entry.active ? "page" : undefined}
                onClick={() => props.onSelect(entry.key)}
              >
                <SettingIcon name={entry.icon} />
                <span class="settings-tab-label">{entry.label}</span>
              </button>
            )}
          </For>
        </nav>

        <div class="settings-body">
          <Show when={props.notice}>
            <p class="settings-ok">{props.notice}</p>
          </Show>
          <Show when={props.error}>
            <p class="settings-err">{props.error}</p>
          </Show>
          {props.children}
        </div>
      </div>
    </Sheet>
  )
}
