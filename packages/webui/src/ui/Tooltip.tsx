import { Show, createSignal, onCleanup } from "solid-js"
import type { JSX } from "solid-js"
import { Portal } from "solid-js/web"

/**
 * `Tooltip` — l'infobulle de l'application, une seule apparence pour tout le reste.
 *
 * Avant, trois familles coexistaient : l'infobulle **dessinée** du rail (`.ui-tip`), l'infobulle
 * **native** du navigateur posée par un `title=` (gris clair, une seconde de délai, police du système,
 * impossible à styler), et le vide. Un même geste — poser le curseur sur une icône — donnait donc deux
 * résultats selon l'endroit de l'écran (relevé le 2026-11-04).
 *
 * Ce composant remplace `title=` partout : il rend la **même** `.ui-tip` que la ligne de session.
 *
 * Trois décisions :
 *  - **`display: contents` sur l'enveloppe.** Elle ne doit pas exister dans la mise en page : un `<span>`
 *    autour d'un bouton de 24 px casserait les `gap` et les largeurs de la barre. `contents` supprime sa
 *    boîte, et les gestionnaires d'événements continuent de remonter depuis l'enfant.
 *  - **Le survol et le focus ouvrent, avec 350 ms de délai.** Sans délai, une souris qui traverse un
 *    écran fait clignoter cinq bulles ; avec, elle ne s'arrête que sur ce qu'on vise. Le clavier obtient
 *    exactement la même bulle, sinon il n'aurait pas l'information.
 *  - **Un panneau ouvert la fait taire.** Même règle que `ui/Row` : un menu et une bulle au même endroit
 *    sont deux panneaux pour une intention.
 */
export function Tooltip(props: {
  /** Le texte de la bulle. Il ne remplace pas le nom accessible : celui-ci reste sur l'élément. */
  label: string
  /** `right` pour une colonne de navigation (la place est à droite), `bottom` pour une barre d'outils. */
  side?: "right" | "bottom"
  children: JSX.Element
}) {
  const [anchor, setAnchor] = createSignal<{ top: number; left: number }>()
  let host: HTMLSpanElement | undefined
  let timer: number | undefined

  const target = () => (host?.firstElementChild as HTMLElement | null) ?? null
  const menuOpen = () => document.querySelector('[role="menu"]') !== null

  const close = () => {
    window.clearTimeout(timer)
    setAnchor()
  }

  const open = () => {
    if (menuOpen()) return
    const element = target()
    if (!element) return
    const rect = element.getBoundingClientRect()
    if (rect.width === 0 && rect.height === 0) return
    timer = window.setTimeout(() => {
      if (menuOpen()) return
      setAnchor(
        props.side === "bottom"
          ? { top: rect.bottom + 6, left: rect.left }
          : { top: rect.top, left: rect.right + 8 },
      )
    }, 350)
  }

  onCleanup(() => window.clearTimeout(timer))

  return (
    <span
      ref={host}
      class="ui-tip-host"
      onMouseEnter={open}
      onMouseLeave={close}
      onFocusIn={open}
      onFocusOut={close}
      onMouseDown={close}
      onKeyDown={(event) => {
        if (event.key === "Escape") close()
      }}
    >
      {props.children}
      <Show when={anchor()}>
        {(at) => (
          <Portal>
            <div class="ui-tip" role="tooltip" style={{ top: `${at().top}px`, left: `${at().left}px` }}>
              {props.label}
            </div>
          </Portal>
        )}
      </Show>
    </span>
  )
}
