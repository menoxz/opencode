import { For, Show } from "solid-js"
import type { PluginEntry } from "../../../nav"
import { PluginIcon } from "../../../icons"
import { FieldRow } from "./FieldRow"

/**
 * `PluginsSection` — ce qui est chargé, et l'ajout d'un spécificateur.
 *
 * Frontière : un plugin se **retire** ou s'**ajoute** ; il ne se configure pas ici. Ses réglages
 * appartiennent au plugin, et un panneau générique qui les inventerait produirait des formulaires que
 * personne ne peut tenir à jour.
 *
 * L'ajout prend un chemin, une URL `file://` ou un nom de paquet npm : c'est la même chose pour le
 * serveur, donc c'est un seul champ avec son exemple en repère.
 */
export function PluginsSection(props: {
  plugins: PluginEntry[]
  spec: string
  busy?: boolean
  onSpec: (value: string) => void
  onAdd: () => void
  onRemove: (spec: string) => void
}) {
  return (
    <section class="settings-block">
      <Show when={props.plugins.length > 0} fallback={<p class="settings-note">no plugin loaded.</p>}>
        <ul class="settings-list">
          <For each={props.plugins}>
            {(plugin) => (
              <li class="settings-list-row">
                <PluginIcon size={16} />
                <span class="settings-list-label" title={plugin.hint}>
                  {plugin.label}
                </span>
                <button
                  class="settings-ghost"
                  title={`Remove ${plugin.label}`}
                  disabled={props.busy}
                  onClick={() => props.onRemove(plugin.hint.split(" · ")[0])}
                >
                  remove
                </button>
              </li>
            )}
          </For>
        </ul>
      </Show>

      <FieldRow label="Add a plugin" desc="local path, file URL, or npm package name" wide>
        <input
          class="settings-input"
          type="text"
          placeholder="path, file:// or npm package"
          value={props.spec}
          onInput={(event) => props.onSpec(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") props.onAdd()
          }}
        />
        <button class="settings-save" disabled={props.busy || !props.spec.trim()} onClick={() => props.onAdd()}>
          {props.busy ? "…" : "Add"}
        </button>
      </FieldRow>
    </section>
  )
}
