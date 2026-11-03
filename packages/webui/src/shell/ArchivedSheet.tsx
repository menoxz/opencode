import { For, Match, Show, Switch, createEffect, createSignal } from "solid-js"
import { Button } from "../ui/button"
import { Icon } from "../ui/icons"
import { Sheet } from "../ui/sheet"
import { archiveSummary, type ArchiveRow, type ArchiveTotals } from "../domain/archived"
import { ArchiveEntry } from "./ArchiveEntry"

/**
 * `ArchivedSheet` — l'archive, **en modale**, ouverte depuis le pied du rail.
 *
 * **Pourquoi une feuille et pas un écran.** Une archive est une visite courte : on y restaure un
 * dossier, on purge un dossier oublié, on regarde ce qu'on avait rangé. La faire prendre la place du
 * chat obligeait à quitter la conversation pour vérifier ce qu'on avait mis de côté — et à revenir.
 * La feuille garde le contexte derrière son voile, se ferme par `Échap`, rend le focus à son ouvreur
 * (tout cela vient de `ui/Sheet`), et ne possède **aucune** adresse : ce n'est pas une destination.
 *
 * Conséquence de structure, et pas de goût : ce fichier vit dans `shell/`, pas dans `screens/` —
 * `screens/AGENTS.md` range explicitement une feuille modale hors des écrans. La projection qui décide
 * du contenu reste pure, dans `domain/archived.ts`.
 *
 * `now` est **rafraîchi à chaque ouverture** : une feuille reste montée entre deux ouvertures, donc un
 * instant capturé au démarrage afficherait « 2 hours ago » pour une session d'il y a deux jours.
 */
export function ArchivedSheet(props: {
  open: boolean
  state: "loading" | "ready" | "error"
  error?: string
  rows: ArchiveRow[]
  totals: ArchiveTotals
  onClose: () => void
  onRetry: () => void
  onRestore: (key: string) => void
  onRestoreAll: () => void
  onOpenSession: (id: string) => void
  onDestroy: (key: string, ids: string[]) => Promise<void>
}) {
  const [now, setNow] = createSignal(Date.now())
  createEffect(() => {
    if (props.open) setNow(Date.now())
  })

  /** « Restore all » n'a de sens qu'à partir de deux dossiers réels : sur un seul, c'est un doublon. */
  const restorable = () => props.rows.filter((row) => !row.missing).length > 1

  return (
    <Sheet open={props.open} title="Archived folders" size="lg" onClose={() => props.onClose()}>
      <div class="archived-body">
        <div class="archived-toolbar">
          <p class="archived-summary">{archiveSummary(props.totals)}</p>
          <Show when={restorable()}>
            <Button variant="quiet" onClick={() => props.onRestoreAll()}>
              Restore all
            </Button>
          </Show>
        </div>

        <Switch>
          <Match when={props.state === "loading"}>
            <div class="archived-list" aria-busy="true" aria-label="Loading the archive">
              <div class="archived-skeleton" />
              <div class="archived-skeleton" />
            </div>
          </Match>

          <Match when={props.state === "error"}>
            <div class="archived-empty">
              <p class="archived-error" role="alert">
                {props.error ?? "The archive could not be read."}
              </p>
              <Button variant="quiet" icon={<Icon name="refresh" size={16} />} onClick={() => props.onRetry()}>
                Try again
              </Button>
            </div>
          </Match>

          <Match when={props.rows.length === 0}>
            <div class="archived-empty">
              <p class="archived-empty-title">Nothing is archived.</p>
              <p class="archived-empty-note">
                Archiving hides a folder from the sidebar without touching the server. Use the “…” button on a folder
                to hide it — it comes back here.
              </p>
            </div>
          </Match>

          <Match when={props.rows.length > 0}>
            <ul class="archived-list">
              <For each={props.rows}>
                {(row) => (
                  <ArchiveEntry
                    row={row}
                    now={now()}
                    onRestore={props.onRestore}
                    onOpenSession={props.onOpenSession}
                    onDestroy={props.onDestroy}
                  />
                )}
              </For>
            </ul>
          </Match>
        </Switch>
      </div>
    </Sheet>
  )
}
