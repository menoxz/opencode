import { Show } from "solid-js"
import { ArchivedSheet } from "./ArchivedSheet"
import { FolderSheet } from "./FolderSheet"
import { ServerSheet } from "./ServerSheet"
import type { ServerInfo } from "../transport/system"
import type { ArchiveRow, ArchiveTotals } from "../domain/archived"

/**
 * `AppOverlays` — l'étage des surfaces flottantes : le retour d'action et les deux feuilles.
 *
 * Sorti de `app.tsx` le 2026-11-03 pour deux raisons, dans cet ordre :
 *  - `app.tsx` atteignait **281 lignes** contre un plafond de 250, et la coupe qui a du sens est celle
 *    du **rendu** : la composition garde le routage et les données, ce fichier garde les surfaces ;
 *  - une feuille a ses propres règles de durée de vie (ouvert/fermé, focus rendu à l'ouvreur,
 *    `Échap`). Les rassembler ici rend visible qu'il n'y en a que deux, et qu'aucune n'est orpheline.
 */
export function AppOverlays(props: {
  notice?: string
  folder: {
    open: boolean
    start: string
    scope?: string
    onClose: () => void
    onUse: (path: string) => void
  }
  server: {
    open: boolean
    info?: ServerInfo
    loading: boolean
    sessions: number
    projects: number
    scope?: string
    onClearScope: () => void
    onClose: () => void
  }
  /**
   * L'archive, en feuille : elle s'ouvre **par-dessus** la conversation et ne la remplace pas. Elle
   * possède sa propre projection (`domain/archived.ts`) et ses trois gestes — restaurer, purger,
   * relire —, que la coque exécute.
   */
  archived: {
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
  }
}) {
  return (
    <>
      {/* Retour d'action : un succès bref, en bas, qui ne vole pas le focus et ne bloque rien. */}
      <Show when={props.notice}>
        <div class="app-notice" role="status">
          {props.notice}
        </div>
      </Show>

      <FolderSheet
        open={props.folder.open}
        start={props.folder.start}
        scope={props.folder.scope}
        onClose={() => props.folder.onClose()}
        onUse={(path) => props.folder.onUse(path)}
      />

      <ServerSheet
        open={props.server.open}
        info={props.server.info}
        loading={props.server.loading}
        sessions={props.server.sessions}
        projects={props.server.projects}
        scope={props.server.scope}
        onClearScope={() => props.server.onClearScope()}
        onClose={() => props.server.onClose()}
      />

      <ArchivedSheet
        open={props.archived.open}
        state={props.archived.state}
        error={props.archived.error}
        rows={props.archived.rows}
        totals={props.archived.totals}
        onClose={() => props.archived.onClose()}
        onRetry={() => props.archived.onRetry()}
        onRestore={(key) => props.archived.onRestore(key)}
        onRestoreAll={() => props.archived.onRestoreAll()}
        onOpenSession={(id) => props.archived.onOpenSession(id)}
        onDestroy={(key, ids) => props.archived.onDestroy(key, ids)}
      />
    </>
  )
}
