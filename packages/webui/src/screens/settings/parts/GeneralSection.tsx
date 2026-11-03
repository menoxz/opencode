import { For, Show } from "solid-js"
import type { Choice, SettingSpec } from "../../../settings"
import { FieldControl } from "./FieldControl"
import { FieldRow } from "./FieldRow"
import { ServerBlock } from "./ServerBlock"

/**
 * `GeneralSection` — une page de réglages **déclarés** : un titre de bloc, ses réglages, rien d'autre.
 *
 * Les sections `general`, `behavior` et `tools` ne sont pas trois écrans : ce sont trois listes de la
 * même forme. Une seule partie les rend, et ajouter un réglage reste une ligne dans
 * `src/settings.ts` — c'est la promesse que l'ancienne version tenait déjà, et qu'on garde.
 */
export function GeneralSection(props: {
  blocks: Array<{ title?: string; specs: SettingSpec[] }>
  choicesOf: (spec: SettingSpec) => Choice[]
  draftOf: (spec: SettingSpec) => string
  /** La valeur enregistrée. Absente, elle vaut la saisie : aucune ligne n'est alors « en attente ». */
  currentOf?: (spec: SettingSpec) => string
  checkedOf: (spec: SettingSpec) => boolean
  busy?: string
  onInput: (spec: SettingSpec, value: string) => void
  onCommit: (spec: SettingSpec, value: string) => void
  footnote?: string
  /** Le bloc serveur n'appartient qu'à la page `general` : ailleurs, il n'a rien à dire. */
  server?: {
    address?: string
    username: string
    password: string
    stored: boolean
    onChange: (field: "username" | "password", value: string) => void
    onSave: () => void
    onForget: () => void
  }
}) {
  return (
    <Show when={props.blocks.length > 0} fallback={<p class="settings-note">nothing declared here.</p>}>
      <For each={props.blocks}>
        {(block) => (
          <section class="settings-block">
            <Show when={block.title}>
              <h3 class="settings-block-title">{block.title}</h3>
            </Show>
            <For each={block.specs}>
              {(spec) => (
                <FieldRow label={spec.label} desc={spec.desc}>
                  <FieldControl
                    spec={spec}
                    draft={props.draftOf(spec)}
                    current={props.currentOf?.(spec) ?? props.draftOf(spec)}
                    checked={props.checkedOf(spec)}
                    choices={props.choicesOf(spec)}
                    busy={props.busy === spec.key}
                    onInput={(value) => props.onInput(spec, value)}
                    onCommit={(value) => props.onCommit(spec, value)}
                  />
                </FieldRow>
              )}
            </For>
          </section>
        )}
      </For>
      <Show when={props.footnote}>
        <p class="settings-note">{props.footnote}</p>
      </Show>
      <Show when={props.server}>
        <ServerBlock {...(props.server as NonNullable<typeof props.server>)} />
      </Show>
    </Show>
  )
}
