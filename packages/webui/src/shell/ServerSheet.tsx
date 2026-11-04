import { For, Show } from "solid-js"
import { Button } from "../ui/button"
import { Sheet } from "../ui/sheet"
import { Tooltip } from "../ui/Tooltip"
import type { ServerInfo } from "../transport/system"

/**
 * `ServerSheet` — ce que le serveur dit de lui-même, et l'état de la portée.
 *
 * Elle remplace deux lignes mortes : un « compte » (`local`) qui n'existe pas — il n'y a aucune
 * authentification dans ce build — et un « settings » qui n'ouvrait rien. Ici, tout est mesuré :
 * santé, version, chemins, nombre de sessions et de projets, portée courante.
 *
 * Elle est **en lecture seule** et l'assume : les routes d'écriture de configuration existent
 * (`PATCH /config`), mais une feuille de réglages sans validation ni retour arrière serait un piège.
 * Tant qu'elle n'est pas écrite correctement, elle n'est pas offerte.
 */
export function ServerSheet(props: {
  open: boolean
  info?: ServerInfo
  loading: boolean
  sessions: number
  projects: number
  scope?: string
  onClearScope: () => void
  onClose: () => void
}) {
  const rows = () => [
    { label: "Status", value: props.info ? (props.info.healthy ? "Healthy" : "Not responding") : "Unknown" },
    { label: "Version", value: props.info?.version ?? "—" },
    { label: "Worktree", value: props.info?.worktree ?? "—" },
    { label: "Directory", value: props.info?.directory ?? "—" },
    { label: "State", value: props.info?.state ?? "—" },
    { label: "Sessions", value: String(props.sessions) },
    { label: "Projects", value: String(props.projects) },
  ]

  return (
    <Sheet
      open={props.open}
      title="Server"
      size="sm"
      onClose={() => props.onClose()}
      footer={
        <Show when={props.scope}>
          <Button variant="quiet" onClick={() => props.onClearScope()}>
            Clear folder scope
          </Button>
        </Show>
      }
    >
      <div class="server">
        <Show when={props.loading}>
          <p class="folder-note">Reading…</p>
        </Show>

        <dl class="server-list">
          <For each={rows()}>
            {(row) => (
              <>
                <dt class="server-key">{row.label}</dt>
                <dd class="server-value">
                  <Tooltip label={row.value} side="bottom">
                    <span>{row.value}</span>
                  </Tooltip>
                </dd>
              </>
            )}
          </For>
          <Show when={props.scope}>
            <dt class="server-key">Scope</dt>
            <dd class="server-value">
              <Tooltip label={props.scope ?? ""} side="bottom">
                <span>{props.scope}</span>
              </Tooltip>
            </dd>
          </Show>
        </dl>

        <p class="folder-note">
          This build has no account: the interface talks to the local server and nothing is sent anywhere else.
        </p>
      </div>
    </Sheet>
  )
}
