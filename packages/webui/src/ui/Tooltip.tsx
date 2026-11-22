import { Show, createSignal, onCleanup } from "solid-js"
import type { JSX } from "solid-js"
import { Portal } from "solid-js/web"
import { focusWasRestored } from "./overlay"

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
  /**
   * La bulle suit le curseur (`D-0022`).
   *
   * Une ligne du fil est large : ancrée à sa **fin**, la bulle d'audit sortait par le bord droit et se
   * faisait couper — un identifiant tronqué ne se recopie pas, or c'est la seule raison d'ouvrir cette
   * bulle. Le pointeur sait où l'on regarde ; la bulle s'y met, à 12 px, et reste dans la fenêtre.
   *
   * Le clavier n'a pas de curseur : il retombe sur le rectangle de l'élément, comme avant.
   */
  follow?: boolean
  children: JSX.Element
}) {
  const [anchor, setAnchor] = createSignal<{ top: number; left: number }>()
  let host: HTMLSpanElement | undefined
  let timer: number | undefined
  /** La dernière position connue du pointeur. Lue au survol, mise à jour au déplacement. */
  let pointer: { x: number; y: number } | undefined
  /** La bulle ouverte est-elle ancrée au curseur ? Un focus garde son rectangle, lui. */
  let atCursor = false

  const target = () => (host?.firstElementChild as HTMLElement | null) ?? null
  const menuOpen = () => document.querySelector('[role="menu"]') !== null

  const close = () => {
    window.clearTimeout(timer)
    atCursor = false
    setAnchor()
  }

  /**
   * La bulle au pointeur, décalée de 12 px et **ramenée dans la fenêtre**.
   *
   * `280` est le plafond de largeur de `.ui-tip` et `80` la hauteur qu'elle prend sur deux lignes : on
   * borne sur la place qu'elle occupe, pas sur zéro, sinon la bulle resterait collée au bord et
   * déborderait encore. Rien de ce calcul ne remonte au fil — c'est une position, pas un état de l'écran.
   */
  const followAt = (x: number, y: number) => {
    setAnchor({
      left: Math.max(8, Math.min(x + 12, window.innerWidth - 280)),
      top: Math.max(8, Math.min(y + 12, window.innerHeight - 80)),
    })
  }

  /** Le repli sans curseur : sous l'élément ou à sa droite. Le clavier, sur une bulle qui suit, va dessous. */
  const rectAt = (rect: DOMRect) =>
    props.follow === true || props.side === "bottom"
      ? { top: rect.bottom + 6, left: rect.left }
      : { top: rect.top, left: rect.right + 8 }

  const open = (fromFocus = false, focused?: Element | null) => {
    if (menuOpen()) return
    /**
     * **Aucune bulle pendant la fenêtre qui suit la fermeture d'un panneau**, quel que soit le chemin —
     * survol compris.
     *
     * C'était la vraie cause du défaut du 2026-11-04 : on clique l'icône « Scope to a folder », le
     * pointeur reste dessus, la feuille s'ouvre par-dessus, on ferme avec `Échap`, la feuille disparaît —
     * et le pointeur se retrouve de nouveau **sur** l'icône. Le navigateur émet alors un `mouseenter`
     * sans que personne n'ait bougé, et l'infobulle s'affichait « toute seule ». Fermer un panneau n'est
     * pas une demande de lire une bulle : elle réapparaîtra au prochain vrai survol, c'est-à-dire quand
     * le pointeur aura quitté la cible puis y sera revenu.
     */
    if (focusWasRestored()) return
    const element = target()
    if (!element) return
    // Un focus qui vient d'un clic souris n'ouvre pas de bulle : le survol s'en charge, et le clavier
    // garde `:focus-visible` pour l'obtenir sans souris.
    // Le contrôle qui répond de `:focus-visible` est **celui qui a reçu le focus**, pas forcément le
    // premier enfant : une enveloppe peut porter un descendant focusable (un `summary` dans un
    // `details`, cas des lignes du fil). Mesuré le 2026-11-20 : `details.matches(':focus-visible')`
    // vaut `false` quand c'est son `summary` qui a le focus, et `true` sur le `summary`.
    if (fromFocus && !(focused ?? element).matches(":focus-visible")) return
    /**
     * Le rectangle n'est lu **qu'une fois**, ici, et seulement s'il sert.
     *
     * Une bulle qui suit le curseur n'a pas besoin de la géométrie de la ligne : la relire à chaque
     * `mousemove` ferait payer une mesure de mise en page par pixel parcouru. Et un élément sans boîte
     * (`width` et `height` à zéro) ne se positionne pas — sauf au curseur, où la position existe.
     */
    const cursor = !fromFocus && props.follow === true && pointer !== undefined
    const rect = cursor ? undefined : element.getBoundingClientRect()
    if (rect && rect.width === 0 && rect.height === 0) return
    timer = window.setTimeout(() => {
      if (menuOpen()) return
      if (fromFocus && focusWasRestored()) return
      if (cursor && pointer) {
        atCursor = true
        followAt(pointer.x, pointer.y)
      } else if (rect) {
        setAnchor(rectAt(rect))
      }
    }, 350)
  }

  onCleanup(() => window.clearTimeout(timer))

  return (
    <span
      ref={host}
      class="ui-tip-host"
      onMouseEnter={(event) => {
        pointer = { x: event.clientX, y: event.clientY }
        open(false)
      }}
      /**
       * Avant l'ouverture, un déplacement ne réveille rien : il ne fait que mettre la position à jour,
       * pour que la bulle naisse là où le pointeur s'est arrêté. Après, elle le suit (`D-0022`), et
       * seules les bulles ouvertes **au curseur** suivent — une bulle ouverte au clavier garde son
       * rectangle, sinon le premier frémissement de la souris la déplacerait sans qu'on l'ait demandé.
       */
      onMouseMove={(event) => {
        pointer = { x: event.clientX, y: event.clientY }
        if (atCursor) followAt(pointer.x, pointer.y)
      }}
      onMouseLeave={close}
      onFocusIn={(event) => open(true, event.target instanceof Element ? event.target : null)}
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
