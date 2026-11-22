import { For, Show, createEffect, createMemo, createSignal } from "solid-js"
import { filterRows, type LogFilter } from "./filter"
import { logRows, logsCopy, type LogInput } from "./model"
import { EventRow } from "./parts/EventRow"

/** La tolérance du bas : un arrondi de mise en page ne doit pas faire croire qu'on a remonté. */
const BOTTOM_SLACK = 24

/**
 * `Logs` — le journal des événements **reçus**, à la place du panneau principal du fil (ADR-017 §H L2).
 *
 * Entrées : `entries`, le journal borné que la coque possède (`transport/events.ts`) et passe telle
 * quelle. Sorties : **aucune** — cette vue Observe, elle ne décide rien, n'appelle aucune route et ne
 * remonte aucune intention.
 *
 * Trois choses qu'elle ne fait pas, et c'est le contrat :
 *  - elle n'existe **pas au repos** : `Thread` ne la monte que lorsque la vue vaut `logs` ;
 *  - elle ne lit ni le transport, ni une globale, ni l'état d'une session : une entrée reçue est une
 *    entrée, même si elle concerne un autre fil (c'est un journal de flux, pas une conversation) ;
 *  - elle n'affiche aucun badge, aucun compteur permanent : le nombre de lignes est l'information.
 *
 * Le journal se lit de haut en bas, du plus ancien au plus récent (D-0023) : quand une ligne arrive,
 * elle s'ajoute **en bas**, et le suivi ne déplace la lecture que si `Follow` est actif. Remonter
 * fige ; seul le bouton recolle, sinon le programme et la main se battraient pour la position.
 */
export function Logs(props: { entries: readonly LogInput[] }) {
  const copy = logsCopy()
  const [filter, setFilter] = createSignal<LogFilter>("significant")
  const [follow, setFollow] = createSignal(true)
  let surface: HTMLDivElement | undefined

  const all = createMemo(() => logRows(props.entries))
  const rows = createMemo(() => filterRows(all(), filter()))

  const atBottom = () => {
    if (!surface) return true
    return surface.scrollTop + surface.clientHeight >= surface.scrollHeight - BOTTOM_SLACK
  }
  const stick = () => {
    if (surface) surface.scrollTop = surface.scrollHeight
  }

  // Après la frame : la hauteur vient d'intégrer la ligne ajoutée, donc le bas est la nouvelle fin.
  createEffect(() => {
    if (rows().length === 0 || !follow()) return
    queueMicrotask(stick)
  })

  return (
    <div class="logs" role="log" aria-label={copy.title} aria-live="off" ref={surface} onScroll={() => { if (!atBottom()) setFollow(false) }}>
      <Show when={all().length > 0} fallback={<p class="logs-empty">{copy.empty}</p>}>
        <div class="logs-head">
          <span class="logs-title">{copy.title}</span>
          <span class="logs-count">{rows().length}</span>
          <button
            type="button"
            class="logs-filter"
            aria-pressed={filter() === "all"}
            onClick={() => setFilter(filter() === "all" ? "significant" : "all")}
          >
            {filter() === "all" ? "All" : "Significant"}
          </button>
          {/* Un vrai bouton **bascule** (F-1122-01) : il posait `true` sans jamais pouvoir poser
              `false`, donc `Paused` restait inatteignable au clic et seul un défilement vers le haut
              figeait la lecture. Le retour en suivi recolle au bas dans la microtâche qui suit, quand
              la hauteur a intégré la dernière ligne. */}
          <button
            type="button"
            class="logs-follow"
            aria-pressed={follow()}
            onClick={() => {
              if (follow()) {
                setFollow(false)
                return
              }
              setFollow(true)
              queueMicrotask(stick)
            }}
          >
            {follow() ? "Follow" : "Paused"}
          </button>
        </div>
        <ol class="logs-list">
          <For each={rows()}>{(row) => <li class="logs-item"><EventRow row={row} /></li>}</For>
        </ol>
      </Show>
    </div>
  )
}
