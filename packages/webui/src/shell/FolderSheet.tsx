import { For, Show, createEffect, createSignal, onCleanup } from "solid-js"
import { Button } from "../ui/button"
import { Icon } from "../ui/icons"
import { Row } from "../ui/row"
import { Sheet } from "../ui/sheet"
import { listFolders, type FolderListing } from "../transport/folder"

/**
 * `FolderSheet` — **ouvrir un dossier**, en trois gestes quel que soit l'endroit où il se trouve.
 *
 * **Ce qui a changé le 2026-11-03, et pourquoi.** La version précédente marchait par descente : un
 * bouton « Up », un chemin affiché en lecture seule, une liste de sous-dossiers, et deux boutons au
 * pied. On choisissait donc un dossier de profondeur *N* en `N + 2` gestes — cinq pour trois niveaux,
 * davantage au-delà — alors que le chemin exact est une information que l'utilisateur possède déjà.
 * Le champ de saisie remplace les trois pièces : on tape ou on colle le chemin, `Entrée` ouvre. Trois
 * gestes, profondeur quelconque. La liste ne disparaît pas pour autant — elle devient la **suggestion**
 * du dossier courant, ce qui sert à qui ne connaît pas le chemin.
 *
 * **Ce qui a été retiré, et pourquoi** : le bouton « Up » (le champ est éditable, `Retour arrière`
 * fait mieux), le chemin en lecture seule (le champ l'affiche), et « Clear scope » (la pastille de
 * portée du rail le fait déjà — un fait, un endroit).
 *
 * **Pourquoi un chargement explicite et non `createResource`** : la première version utilisait une
 * ressource dont la source dépendait de `props.open` et d'un signal posé dans un effet. Mesuré sur la
 * page réelle : la feuille restait indéfiniment sur « Reading… » alors qu'un `fetch` direct du même
 * chemin rendait 152 entrées en 15 ms. La feuille porte donc son état et un compteur de séquence :
 * une réponse tardive ne peut pas écraser une plus récente.
 *
 * **Le délai de 120 ms** n'est pas décoratif : sans lui, chaque touche d'un chemin tapé à la main
 * lance une lecture de dossier, et la liste clignote pendant la frappe.
 */
type LoadState = { status: "idle" } | { status: "loading" } | { status: "ready"; listing: FolderListing } | { status: "error"; error: string }

export function FolderSheet(props: {
  open: boolean
  start: string
  scope?: string
  onClose: () => void
  onUse: (path: string) => void
}) {
  const [path, setPath] = createSignal("")
  const [state, setState] = createSignal<LoadState>({ status: "idle" })
  let sequence = 0
  let timer: ReturnType<typeof setTimeout> | undefined

  // À l'ouverture, on repart de la portée courante, sinon du dossier de travail du serveur.
  createEffect(() => {
    if (props.open) setPath(props.scope ?? props.start)
  })

  createEffect(() => {
    if (!props.open) return
    const target = path().trim()
    const mine = ++sequence
    clearTimeout(timer)
    if (!target) {
      setState({ status: "idle" })
      return
    }
    setState({ status: "loading" })
    timer = setTimeout(() => {
      listFolders(target)
        .then((listing) => {
          if (mine === sequence) setState({ status: "ready", listing })
        })
        .catch((cause: unknown) => {
          if (mine === sequence) setState({ status: "error", error: cause instanceof Error ? cause.message : String(cause) })
        })
    }, 120)
  })

  onCleanup(() => clearTimeout(timer))

  const listing = () => (state().status === "ready" ? (state() as { listing: FolderListing }).listing : undefined)
  /** Le chemin retenu : celui que le serveur a **confirmé**, jamais celui qu'on a tapé. */
  const chosen = () => listing()?.path ?? ""
  const entries = () => listing()?.entries ?? []

  const submit = () => {
    const target = chosen()
    if (target) props.onUse(target)
  }

  return (
    <Sheet
      open={props.open}
      title="Open a folder"
      size="sm"
      onClose={() => props.onClose()}
      initialFocus=".folder-input"
      footer={
        <Button disabled={!chosen()} onClick={submit}>
          Open
        </Button>
      }
    >
      <div class="folder">
        <input
          class="folder-input"
          type="text"
          spellcheck={false}
          autocomplete="off"
          aria-label="Folder path"
          placeholder="C:/path/to/folder"
          value={path()}
          ref={(element) => {
            // Sélectionné à l'ouverture : on vient pour coller ou remplacer, pas pour éditer au
            // caractère. Le focus, lui, est posé par `Sheet` (`initialFocus`).
            queueMicrotask(() => element.select())
          }}
          onInput={(event) => setPath(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return
            event.preventDefault()
            submit()
          }}
        />

        <Show when={state().status === "loading"}>
          <p class="folder-note">Reading…</p>
        </Show>

        <Show when={state().status === "error"}>
          <p class="folder-error">Could not read this folder — {(state() as { error: string }).error}</p>
        </Show>

        <Show when={state().status === "ready"}>
          <Show when={entries().length > 0} fallback={<p class="folder-note">No subfolder here.</p>}>
            <div class="folder-list">
              <For each={entries()}>
                {(entry) => (
                  <Row leading={<Icon name="folder" />} label={entry.name} tip={<span>{entry.path}</span>} onClick={() => setPath(entry.path)} />
                )}
              </For>
            </div>
          </Show>
        </Show>
      </div>
    </Sheet>
  )
}
