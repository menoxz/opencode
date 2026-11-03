import { Show } from "solid-js"
import { FolderSheet } from "./FolderSheet"
import { ServerSheet } from "./ServerSheet"
import type { ServerInfo } from "../transport/system"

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
   * Les réglages ont été retirés le 2026-11-03 : leur seul contenu était la liste des dossiers
   * archivés, maintenant que ces dossiers restent dans le rail et s'y restaurent. Une feuille vide
   * n'est pas une feuille — c'est un bouton qui ment.
   */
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
    </>
  )
}
