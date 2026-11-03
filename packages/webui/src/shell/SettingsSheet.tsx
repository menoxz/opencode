import { For, Show } from "solid-js"
import { Button } from "../ui/button"
import { Icon } from "../ui/icons"
import { Row } from "../ui/row"
import { Sheet } from "../ui/sheet"

/**
 * `SettingsSheet` — les réglages que cette interface possède **réellement** : les dossiers archivés,
 * et la portée courante. Rien d'autre, et c'est la règle.
 *
 * Ce qu'on n'y met pas : un thème (il n'y en a qu'un, ADR-013), un compte (il n'y a pas
 * d'authentification dans ce build), une page de préférences à cases. Une feuille de réglages qui
 * liste des options sans effet est une fiction — c'est exactement ce que la version précédente
 * avait, et ce qui a été retiré le 2026-11-03.
 *
 * **L'archivage vit ici parce que c'est son retour arrière.** Archiver retire un dossier du rail ;
 * sans un endroit qui les montre, l'archivage serait une suppression déguisée. Restaurer est donc un
 * clic sur la ligne, sans confirmation : le geste annule un geste, et l'annulation ne demande pas de
 * preuve.
 */
export type ArchivedEntry = {
  /** La clé du dossier — c'est elle qui est stockée, jamais le nom. */
  id: string
  name: string
  path: string
}

export function SettingsSheet(props: {
  open: boolean
  archived: ArchivedEntry[]
  scope?: string
  onRestore: (id: string) => void
  onClearScope: () => void
  onClose: () => void
}) {
  return (
    <Sheet
      open={props.open}
      title="Settings"
      size="sm"
      onClose={() => props.onClose()}
      footer={
        <Show when={props.scope}>
          <Button variant="quiet" onClick={() => props.onClearScope()}>
            Clear scope
          </Button>
        </Show>
      }
    >
      <div class="settings">
        <h3 class="settings-heading">Archived folders</h3>

        <Show
          when={props.archived.length > 0}
          fallback={<p class="settings-note">No archived folder. Use the archive button on a folder to hide it from the rail.</p>}
        >
          <div class="settings-list">
            <For each={props.archived}>
              {(entry) => (
                <Row
                  leading={<Icon name="folder" />}
                  label={entry.name}
                  meta={entry.path}
                  title={`Restore ${entry.name}`}
                  onClick={() => props.onRestore(entry.id)}
                />
              )}
            </For>
          </div>
        </Show>

        <Show when={props.archived.length > 0}>
          <p class="settings-note">Click a folder to put it back in the rail.</p>
        </Show>
      </div>
    </Sheet>
  )
}
