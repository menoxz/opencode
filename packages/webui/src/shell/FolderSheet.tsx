import { For, Show, createEffect, createSignal, onCleanup } from "solid-js"
import { Button } from "../ui/button"
import { Icon } from "../ui/icons"
import { Row } from "../ui/row"
import { Sheet } from "../ui/sheet"
import { listFolders, type FolderListing } from "../transport/folder"

/**
 * `FolderSheet` — **ajouter un dossier** aux espaces de travail, en descendant l'arborescence.
 *
 * **Ce qui a changé le 2026-11-04, et pourquoi.** La version précédente ouvrait un **champ de saisie**
 * prérempli avec le chemin courant, et le bouton principal ouvrait ce chemin. À l'usage, ce champ était
 * un piège : il affichait `C:/jeanluc/app_manager` et l'on croyait avoir choisi un dossier alors qu'on
 * regardait une chaîne de caractères (relevé sur la page réelle). Le chemin n'est pas une chose qu'on
 * choisit, c'est une chose qu'on traverse — d'où le retour à la descente : un fil d'Ariane en lecture
 * seule, la liste des sous-dossiers, et une action explicite « Add this folder ».
 *
 * Trois décisions :
 *  - **Le fil d'Ariane ne se modifie pas.** Il dit où l'on est ; le modifier n'ajouterait rien que la
 *    descente ne fasse, et il redeviendrait le champ qui a induit en erreur.
 *  - **Un dossier se choisit en le traversant, et s'ajoute par un geste nommé.** Cliquer une ligne
 *    descend ; « Add this folder » ajoute le dossier courant. Deux gestes distincts, deux mots distincts.
 *  - **Chaque ligne porte un ajout direct**, à droite : quand on voit le dossier qu'on veut, on l'ajoute
 *    sans y entrer puis ressortir.
 *
 * Le chargement est explicite, avec un compteur de séquence : une réponse tardive ne peut pas écraser une
 * plus récente (défaut mesuré le 2026-11-03 avec `createResource`, qui laissait « Reading… »).
 */
type LoadState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready"; listing: FolderListing }
  | { status: "error"; error: string }

export function FolderSheet(props: {
  open: boolean
  start: string
  onClose: () => void
  onUse: (path: string) => void
}) {
  const [path, setPath] = createSignal("")
  const [state, setState] = createSignal<LoadState>({ status: "idle" })
  let sequence = 0

  // À l'ouverture, on repart du dossier de travail du serveur : c'est le seul point de départ qui
  // existe réellement (un dossier qu'on vient d'ajouter n'est pas une racine de navigation).
  createEffect(() => {
    if (props.open) setPath(props.start)
  })

  createEffect(() => {
    if (!props.open) return
    const target = path().trim()
    const mine = ++sequence
    if (target.length === 0) {
      setState({ status: "idle" })
      return
    }
    setState({ status: "loading" })
    listFolders(target)
      .then((listing) => {
        if (mine === sequence) setState({ status: "ready", listing })
      })
      .catch((error: unknown) => {
        if (mine === sequence) setState({ status: "error", error: error instanceof Error ? error.message : String(error) })
      })
  })

  onCleanup(() => {
    sequence++
  })

  const listing = () => {
    const current = state()
    return current.status === "ready" ? current.listing : undefined
  }

  return (
    <Sheet open={props.open} title="Add a workspace folder" onClose={props.onClose}>
      <div class="folder-sheet">
        <p class="folder-path" title={path()}>
          {path()}
        </p>

        <Show when={listing()?.parent}>
          {(parent) => (
            <Row
              leading={<Icon name="back" />}
              label="Parent folder"
              tip={<span>{parent()}</span>}
              onClick={() => setPath(parent())}
            />
          )}
        </Show>

        <Show when={state().status === "loading"}>
          <p class="folder-note">Reading…</p>
        </Show>

        <Show when={state().status === "error"}>
          <p class="folder-error" role="alert">
            {state().status === "error" ? (state() as { error: string }).error : ""}
          </p>
        </Show>

        <Show when={listing()}>
          {(current) => (
            <Show
              when={current().entries.length > 0}
              fallback={<p class="folder-note">No subfolder here — this folder can be added as it is.</p>}
            >
              <ul class="folder-list">
                <For each={current().entries}>
                  {(entry) => (
                    <li>
                      <Row
                        leading={<Icon name="folder" />}
                        label={entry.name}
                        tip={<span>{entry.path}</span>}
                        onClick={() => setPath(entry.path)}
                        action={
                          <button
                            class="folder-add"
                            type="button"
                            aria-label={`Add ${entry.name}`}
                            title={`Add ${entry.name}`}
                            onClick={(event) => {
                              event.stopPropagation()
                              props.onUse(entry.path)
                            }}
                          >
                            <span aria-hidden="true">+</span>
                          </button>
                        }
                      />
                    </li>
                  )}
                </For>
              </ul>
            </Show>
          )}
        </Show>

        <div class="folder-actions">
          <Button variant="quiet" onClick={props.onClose}>
            Cancel
          </Button>
          <Button
            icon={<Icon name="folder-plus" />}
            disabled={path().trim().length === 0}
            onClick={() => props.onUse(path())}
          >
            Add this folder
          </Button>
        </div>
      </div>
    </Sheet>
  )
}
