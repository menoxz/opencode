import { For, Show, createEffect, createMemo, createSignal } from "solid-js"
import type { ThreadTurn } from "../../domain/thread"
import { auditRows, filterAudit, logsCopy, type AuditFilter } from "./model"
import { AuditRow } from "./parts/AuditRow"

/** La tolérance du bas : un arrondi de mise en page ne doit pas faire croire qu'on a remonté. */
const BOTTOM_SLACK = 24

/**
 * `Logs` — la **piste d'audit** de la session, à la place du panneau principal du fil (D-0025).
 *
 * Entrées : `turns`, la projection que le fil possède déjà (`domain/thread.ts`). Sorties : **aucune** —
 * cette vue Observe : elle ne décide rien, n'appelle aucune route, ne remonte aucune intention.
 *
 * Trois choses qu'elle ne fait pas, et c'est le contrat :
 *  - elle n'existe **pas au repos** : `Thread` ne la monte que lorsque la vue vaut `logs` ;
 *  - elle ne lit **ni le transport ni une globale** : la source est l'historique de la session, donc
 *    recharger la session recharge l'audit, et aucune ligne ne vient d'une autre session ;
 *  - elle n'affiche aucun badge, aucun compteur permanent : le nombre de lignes visibles est l'information.
 *
 * La piste se lit de haut en bas, dans l'ordre du serveur : quand une ligne arrive, elle s'ajoute **en
 * bas**, et le suivi ne déplace la lecture que si `Follow` est actif. Remonter fige ; seul le bouton
 * recolle, sinon le programme et la main se battraient pour la position.
 */
export function Logs(props: { turns: readonly ThreadTurn[] }) {
  const copy = logsCopy()
  const [filter, setFilter] = createSignal<AuditFilter>("actions")
  const [follow, setFollow] = createSignal(true)
  let surface: HTMLDivElement | undefined

  const all = createMemo(() => auditRows(props.turns))
  const rows = createMemo(() => filterAudit(all(), filter()))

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
    <div
      class="logs"
      role="log"
      aria-label={copy.title}
      aria-live="off"
      ref={surface}
      onScroll={() => {
        if (!atBottom()) setFollow(false)
      }}
    >
      <Show when={all().length > 0} fallback={<p class="logs-empty">{copy.empty}</p>}>
        <div class="logs-head">
          <span class="logs-title">{copy.title}</span>
          <span class="logs-count">{rows().length}</span>
          {/* Le défaut est `Actions` : ce qui a été **fait**. `All` ajoute le texte produit, qui noie
              les appels sans les expliquer — mais masquer n'est pas perdre, le retour est à un clic. */}
          <button
            type="button"
            class="logs-filter"
            aria-pressed={filter() === "all"}
            onClick={() => setFilter(filter() === "all" ? "actions" : "all")}
          >
            {filter() === "all" ? "All" : "Actions"}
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
        {/* `Actions` peut ne rien garder d'une session qui n'a fait qu'écrire : le dire, plutôt que
            laisser une liste vide sous un compte à zéro. */}
        <Show when={rows().length === 0}>
          <p class="logs-empty">{copy.empty}</p>
        </Show>
        <ol class="logs-list">
          <For each={rows()}>
            {(row) => (
              <li class="logs-item">
                <AuditRow row={row} />
              </li>
            )}
          </For>
        </ol>
      </Show>
    </div>
  )
}
