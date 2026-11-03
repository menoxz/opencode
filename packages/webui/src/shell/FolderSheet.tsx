import { For, Show, createEffect, createSignal } from "solid-js"
import { Button } from "../ui/button"
import { Icon } from "../ui/icons"
import { Row } from "../ui/row"
import { Sheet } from "../ui/sheet"
import { listFolders, type FolderListing } from "../transport/folder"

/**
 * `FolderSheet` — le parcours de dossiers, qui pose une **portée** sur le rail.
 *
 * Ce qui a changé le 2026-11-03 : l'ancien bouton « Open a folder » ne faisait rien. L'API ne permet
 * pas de créer un projet, donc un parcours qui prétendrait « ouvrir » un dossier mentirait. Ce qu'il
 * fait réellement, et qui se vérifie : il **filtre les sessions** à celles dont le dossier est sous
 * le chemin choisi (`transport/folder.ts` → `isInside`, testé).
 *
 * **Pourquoi un chargement explicite et non `createResource`** : la première version utilisait une
 * ressource dont la source dépendait de `props.open` et d'un signal posé dans un effet. Mesuré sur la
 * page réelle : la feuille restait indéfiniment sur « Reading… » alors qu'un `fetch` direct du même
 * chemin rendait 152 entrées en 15 ms. Plutôt que de deviner les transitions internes de la
 * ressource, la feuille porte son état : `idle | loading | ready | error`, un compteur de séquence, et
 * une promesse qui se termine **toujours**. Une réponse tardive ne peut pas écraser une plus récente.
 */
type LoadState = { status: "idle" } | { status: "loading" } | { status: "ready"; listing: FolderListing } | { status: "error"; error: string }

export function FolderSheet(props: {
  open: boolean
  start: string
  scope?: string
  onClose: () => void
  onUse: (path: string) => void
  onClearScope: () => void
}) {
  const [path, setPath] = createSignal(props.start)
  const [state, setState] = createSignal<LoadState>({ status: "idle" })
  let sequence = 0

  // À l'ouverture, on repart de la portée courante, sinon du dossier de travail du serveur.
  createEffect(() => {
    if (props.open) setPath(props.scope ?? props.start)
  })

  createEffect(() => {
    const open = props.open
    const target = open ? path() : ""
    if (!target) return
    const mine = ++sequence
    setState({ status: "loading" })
    listFolders(target)
      .then((listing) => {
        if (mine === sequence) setState({ status: "ready", listing })
      })
      .catch((cause: unknown) => {
        if (mine === sequence) setState({ status: "error", error: cause instanceof Error ? cause.message : String(cause) })
      })
  })

  const listing = () => (state().status === "ready" ? (state() as { listing: FolderListing }).listing : undefined)
  const current = () => listing()?.path ?? path()
  const entries = () => listing()?.entries ?? []

  return (
    <Sheet
      open={props.open}
      title="Scope to a folder"
      size="sm"
      onClose={() => props.onClose()}
      footer={
        <>
          <Show when={props.scope}>
            <Button variant="quiet" onClick={() => props.onClearScope()}>
              Clear scope
            </Button>
          </Show>
          <Button disabled={!current()} onClick={() => props.onUse(current())}>
            Use this folder
          </Button>
        </>
      }
    >
      <div class="folder">
        <div class="folder-bar">
          <Button
            variant="quiet"
            icon={<Icon name="back" />}
            disabled={!listing()?.parent}
            onClick={() => setPath(listing()?.parent ?? current())}
          >
            Up
          </Button>
          <span class="folder-path" title={current()}>
            {current()}
          </span>
        </div>

        <Show when={state().status === "loading"}>
          <p class="folder-note">Reading…</p>
        </Show>

        <Show when={state().status === "error"}>
          <p class="folder-error">Could not read this folder — {(state() as { error: string }).error}</p>
        </Show>

        <Show when={state().status === "ready"}>
          <Show when={entries().length > 0} fallback={<p class="folder-note">No subfolder.</p>}>
            <div class="folder-list">
              <For each={entries()}>
                {(entry) => (
                  <Row leading={<Icon name="folder" />} label={entry.name} title={entry.path} onClick={() => setPath(entry.path)} />
                )}
              </For>
            </div>
          </Show>
        </Show>
      </div>
    </Sheet>
  )
}
