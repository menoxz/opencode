import type { ProjectGroup } from "../screens/rail/model"
import { Rail } from "../screens/rail/Rail"
import { Brand } from "./Brand"

/**
 * `AppRail` — la zone de navigation, assemblée hors de `app.tsx`.
 *
 * Même coupe que `AppOverlays`, et pour la même raison : `app.tsx` est le point de composition, il
 * porte le routage, les ressources et l'état partagé — et il a un plafond de 250 lignes
 * (`packages/webui/AGENTS.md`). Une zone qui reçoit dix-huit intentions et quatre états n'a pas
 * besoin d'être lue pour comprendre la composition ; elle a besoin d'être ailleurs.
 *
 * La marque est dessinée **ici** et pas dans l'écran : `Rail` reçoit son identité en prop, donc il ne
 * connaît ni `Brand`, ni la version de l'interface.
 */
export function AppRail(props: {
  groups: ProjectGroup[]
  state: "loading" | "ready" | "error"
  error?: string
  activeProjectId?: string
  activeSessionId?: string
  scope?: string
  archived: string[]
  offline: boolean
  onNewSession: () => void
  onNewProject: () => void
  onOpenFolder: () => void
  onSelectSession: (id: string) => void
  onServer: () => void
  onArchived: () => void
  onHide: () => void
  onRename: (id: string, title: string) => void
  onDelete: (id: string) => void
  onCopy: (value: string, label: string) => void
  onScope: (path: string | undefined) => void
  /** Dossiers proposés pour le dossier de démarrage des nouvelles sessions. */
  folders?: Array<{ name: string; path: string }>
  onClearScope: () => void
  onArchive: (id: string) => void
  onRetry: () => void
}) {
  return (
    <Rail
      identity={
        <div class="rail-brand">
          <div class="rail-brand-row">
            <Brand size={24} />
            <span class="rail-version">v2</span>
          </div>
        </div>
      }
      groups={props.groups}
      state={props.state}
      error={props.error}
      activeProjectId={props.activeProjectId}
      activeSessionId={props.activeSessionId}
      scope={props.scope}
      archived={props.archived}
      offline={props.offline}
      onNewSession={props.onNewSession}
      onNewProject={props.onNewProject}
      onOpenFolder={props.onOpenFolder}
      onSelectSession={props.onSelectSession}
      onServer={props.onServer}
      onArchived={props.onArchived}
      onHide={props.onHide}
      onRename={props.onRename}
      onDelete={props.onDelete}
      onCopy={props.onCopy}
      onScope={props.onScope}
        folders={props.folders}
        onClearScope={props.onClearScope}
      onArchive={props.onArchive}
      onRetry={props.onRetry}
    />
  )
}
