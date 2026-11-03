import { For, Match, Switch } from "solid-js"
import { ArchiveFolder } from "./parts/ArchiveFolder"
import { ArchiveHead } from "./parts/ArchiveHead"
import { ArchiveEmpty } from "./parts/ArchiveEmpty"
import { ArchiveError } from "./parts/ArchiveError"
import { ArchiveLoading } from "./parts/ArchiveLoading"
import { archiveSummary, type ArchiveRow, type ArchiveTotals } from "./model"

/**
 * `Archived` — l'écran des dossiers rangés : `#/archived`.
 *
 * **Pourquoi un écran et pas une feuille.** Une feuille est un état ; celui-ci est une destination. On
 * y arrive par le pied du rail, on peut y revenir par un fragment partageable, la quitter par le
 * bouton retour du navigateur, et la recharger sans perdre la liste. Une archive ne montre pas quelque
 * chose qui doit se lire en passant : elle montre ce qu'on a **mis de côté**, et c'est une visite.
 *
 * **Ce que l'écran possède**, et rien d'autre : l'instant de référence (`now`, figé au montage, comme
 * dans le rail — sinon chaque rendu vieillit les âges sous le curseur), et la composition de ses
 * parties. Les lignes viennent de `model.ts`, les gestes de la coque : l'écran ne décide ni d'un
 * archivage, ni d'une suppression, il les **demande**.
 */
export function Archived(props: {
  state: "loading" | "ready" | "error"
  error?: string
  rows: ArchiveRow[]
  totals: ArchiveTotals
  onBack: () => void
  onRetry: () => void
  onRestore: (key: string) => void
  onRestoreAll: () => void
  onOpenSession: (id: string) => void
  onDestroy: (key: string, ids: string[]) => Promise<void>
}) {
  const now = Date.now()

  return (
    <div class="archived">
      <ArchiveHead
        summary={archiveSummary(props.totals)}
        onBack={props.onBack}
        onRestoreAll={props.totals.folders > 1 ? props.onRestoreAll : undefined}
      />

      <Switch>
        <Match when={props.state === "loading"}>
          <ArchiveLoading />
        </Match>

        <Match when={props.state === "error"}>
          <ArchiveError message={props.error ?? "The archive could not be read."} onRetry={props.onRetry} />
        </Match>

        <Match when={props.rows.length === 0}>
          <ArchiveEmpty onBack={props.onBack} />
        </Match>

        <Match when={props.rows.length > 0}>
          <div class="archived-rows">
            <For each={props.rows}>
              {(row) => (
                <ArchiveFolder
                  row={row}
                  now={now}
                  onRestore={props.onRestore}
                  onOpenSession={props.onOpenSession}
                  onDestroy={props.onDestroy}
                />
              )}
            </For>
          </div>
        </Match>
      </Switch>
    </div>
  )
}
