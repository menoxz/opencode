import { For, Show, createEffect, createSignal, onCleanup } from "solid-js"
import { Button } from "../ui/button"
import { Sheet } from "../ui/sheet"
import {
  readPermission,
  writePermission,
  type PermissionAction,
  type PermissionRules,
} from "../transport/permission-config"
import {
  ACCESS_ACTIONS,
  accessGroups,
  actionLabel,
  globalNote,
  isCurrent,
  patternNote,
  ruleSummary,
  type AccessRow,
} from "./access-model"

/**
 * `AccessSheet` — le périmètre d'accès, réglé depuis la feuille de réglages (`AC-14`, `D-0003`).
 *
 * Une **feuille**, pas un écran : elle s'ouvre depuis `ServerSheet` et n'existe pas au repos — pas de
 * panneau permanent, pas de compteur, pas de badge (`AC-4`). `Sheet` fournit ce que la promesse
 * demande (Échap, focus piégé puis rendu à l'ouvreur) ; cette surface n'ajoute que du contenu.
 *
 * Trois décisions, chacune contre un mensonge possible :
 *  - **Le dossier est celui du shell**, pas `process.cwd()` : il arrive par props, il s'affiche, et
 *    c'est lui que portent la lecture et l'écriture (`?directory=`). Un réglage écrit dans un autre
 *    dossier que celui qu'on regarde est un réglage qui ne s'appliquera pas là où on croit.
 *  - **« Saved » n'apparaît qu'après une relecture** : `writePermission` rend `ok` seulement si le
 *    serveur a gardé la règle. Un échec affiche le message exact du transport (`role="alert"`), avec
 *    son statut — jamais un état optimiste qu'on croirait enregistré.
 *  - **Une seule écriture par geste.** Choisir la valeur déjà en place ne fait aucune requête, et
 *    l'outil en cours d'écriture désactive ses trois issues : deux clics rapides ne peuvent pas
 *    produire deux `PATCH` concurrents dont le dernier écraserait le premier.
 */

type State =
  | { status: "loading" }
  | { status: "ready"; rules: PermissionRules }
  | { status: "error"; message: string }

export function AccessSheet(props: { open: boolean; directory: string; onClose: () => void }) {
  const [state, setState] = createSignal<State>({ status: "loading" })
  const [saving, setSaving] = createSignal<string>()
  const [saved, setSaved] = createSignal<string>()
  const [failure, setFailure] = createSignal<string>()
  let controller: AbortController | undefined

  const rules = () => {
    const current = state()
    return current.status === "ready" ? current.rules : undefined
  }
  const loadFailure = () => {
    const current = state()
    return current.status === "error" ? current.message : undefined
  }

  const load = async (directory: string) => {
    controller?.abort()
    const next = new AbortController()
    controller = next
    setState({ status: "loading" })
    setSaved()
    setFailure()
    try {
      const loaded = await readPermission({ directory: directory || undefined, signal: next.signal })
      if (next.signal.aborted) return
      setState({ status: "ready", rules: loaded })
    } catch (error) {
      if (next.signal.aborted) return
      setState({ status: "error", message: error instanceof Error ? error.message : String(error) })
    }
  }

  // Le dossier fait partie de la dépendance : changer d'espace de travail relit le bon périmètre.
  createEffect(() => {
    if (!props.open) return
    void load(props.directory)
  })

  onCleanup(() => controller?.abort())

  const choose = async (row: AccessRow, action: PermissionAction) => {
    if (saving() || isCurrent(row, action)) return
    setSaved()
    setFailure()
    setSaving(row.tool)
    const result = await writePermission(row.tool, action, { directory: props.directory || undefined })
    setSaving()
    if (!result.ok) {
      setFailure(result.message)
      return
    }
    setState({ status: "ready", rules: result.rules })
    setSaved(`${row.label} saved — ${actionLabel(action)}`)
  }

  const global = () => {
    const current = rules()
    return current ? globalNote(current) : undefined
  }

  return (
    <Sheet
      open={props.open}
      title="Access"
      size="md"
      onClose={() => props.onClose()}
      footer={
        <>
          <div class="access-feedback">
            <Show when={saved()}>
              <p class="access-status" role="status">
                {saved()}
              </p>
            </Show>
            <Show when={failure()}>
              <p class="access-failure" role="alert">
                {failure()}
              </p>
            </Show>
          </div>
          <Button variant="quiet" onClick={() => props.onClose()}>
            Close
          </Button>
        </>
      }
    >
      <div class="access">
        <div class="access-scope">
          <p class="access-key">Folder</p>
          <p class="access-folder" title={props.directory}>
            {props.directory || "Server default"}
          </p>
        </div>

        <p class="access-note">
          What the agent may do without stopping to ask. Changes are written to the configuration of this folder.
        </p>

        <Show when={state().status === "loading"}>
          <p class="access-note">Reading the current rules…</p>
        </Show>

        <Show when={loadFailure()}>
          <div class="access-error">
            <p class="access-failure" role="alert">
              {loadFailure()}
            </p>
            <Button variant="quiet" onClick={() => void load(props.directory)}>
              Try again
            </Button>
          </div>
        </Show>

        <Show when={global()}>
          <p class="access-note">{global()}</p>
        </Show>

        <Show when={rules()}>
          {(loaded) => (
            <For each={accessGroups(loaded())}>
              {(group) => (
                <section class="access-group">
                  <h3 class="access-group-title">{group.title}</h3>
                  <p class="access-note">{group.note}</p>
                  <For each={group.rows}>
                    {(row) => (
                      <div class="access-row">
                        <div class="access-row-head">
                          <span class="access-label">{row.label}</span>
                          <span class="access-value">{ruleSummary(row)}</span>
                        </div>
                        <Show when={patternNote(row)}>
                          <p class="access-note">{patternNote(row)}</p>
                        </Show>
                        <div class="access-choices" role="group" aria-label={`${row.label} — permission`}>
                          <For each={ACCESS_ACTIONS}>
                            {(action) => (
                              <Button
                                variant={isCurrent(row, action) ? "primary" : "quiet"}
                                disabled={isCurrent(row, action) || saving() === row.tool}
                                onClick={() => void choose(row, action)}
                              >
                                {actionLabel(action)}
                              </Button>
                            )}
                          </For>
                        </div>
                      </div>
                    )}
                  </For>
                </section>
              )}
            </For>
          )}
        </Show>
      </div>
    </Sheet>
  )
}
