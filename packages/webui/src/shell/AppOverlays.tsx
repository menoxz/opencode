import { Show, createEffect, createSignal } from "solid-js"
import { AccessSheet } from "./AccessSheet"
import { ArchivedSheet } from "./ArchivedSheet"
import { FolderSheet } from "./FolderSheet"
import { PermissionDrawer } from "./PermissionDrawer"
import { ServerSheet } from "./ServerSheet"
import type { ServerInfo } from "../transport/system"
import type { ArchiveRow, ArchiveTotals } from "../domain/archived"

/**
 * `AppOverlays` — l'étage des surfaces flottantes : le retour d'action et les feuilles.
 *
 * Sorti de `app.tsx` le 2026-11-03 pour deux raisons, dans cet ordre :
 *  - `app.tsx` atteignait **281 lignes** contre un plafond de 250, et la coupe qui a du sens est celle
 *    du **rendu** : la composition garde le routage et les données, ce fichier garde les surfaces ;
 *  - une feuille a ses propres règles de durée de vie (ouvert/fermé, focus rendu à l'ouvreur,
 *    `Échap`). Les rassembler ici rend visible qu'il n'y en a que quatre, et qu'aucune n'est orpheline.
 *
 * La feuille d'accès (`AccessSheet`) n'a pas d'entrée dans `app.tsx` : elle **descend** de la feuille
 * serveur, qui est son seul ouvreur. Son état vit donc ici, et le dossier du workspace lui est passé
 * tel quel — c'est ce dossier, pas un défaut, que la feuille lit et écrit (`AC-14`).
 */
export function AppOverlays(props: {
  notice?: string
  /**
   * La session affichée. Le tiroir de permission en dépend : une demande n'appartient qu'à une
   * session, et la décision ne doit apparaître que sur le fil qu'elle bloque (ADR-017 §H L3).
   */
  sessionId?: string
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
  /**
   * La feuille d'accès a son propre état, et il est **local** : elle ne s'ouvre que depuis la feuille
   * serveur, donc aucune autre surface de `app.tsx` n'a à la connaître. Le dossier visé est celui du
   * workspace sélectionné ; à défaut, le dossier de travail annoncé par le serveur.
   */
  const [access, setAccess] = createSignal(false)
  const workspace = () => props.server.scope ?? props.folder.start

  /**
   * Une seule feuille à la fois : ouvrir la boîte à dossiers ou l'archive referme l'accès. Sans cette
   * règle, deux voiles se superposeraient et `Échap` fermerait celle du dessous.
   */
  createEffect(() => {
    if (props.folder.open || props.server.open || props.archived.open) setAccess(false)
  })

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
        onOpenAccess={() => {
          // Fermer d'abord : deux voiles empilés rendraient `Échap` ambigu.
          props.server.onClose()
          setAccess(true)
        }}
        onClose={() => props.server.onClose()}
      />

      <AccessSheet open={access()} directory={workspace()} onClose={() => setAccess(false)} />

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

      {/* Le tiroir de permission est monté **ici**, pas dans le fil : c'est une décision bloquante,
          elle survit au défilement et ne se ferme pas tant qu'elle attend (ADR-017 §H L3). */}
      <PermissionDrawer sessionId={props.sessionId} />
    </>
  )
}
