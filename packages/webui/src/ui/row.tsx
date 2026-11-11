import { Show, createEffect, createMemo, createSignal, createUniqueId, onCleanup, onMount } from "solid-js"
import type { JSX } from "solid-js"
import { Portal } from "solid-js/web"
import { GlyphSpinner } from "./glyph-spinner"

/**
 * `Row` — une ligne de liste (contrat §6).
 *
 * Trois comportements vivent ici plutôt que chez chaque appelant, parce qu'ils demandent la même
 * mécanique et qu'ils dérivent au premier oubli :
 *
 * 1. **Bouton natif pour le geste principal.** La ligne contenait `role="button"` et ses commandes :
 *    son nom accessible valait « New session 34m Delete? Confirm deleting New session Cancel ».
 *    Désormais un vrai `<button>` et les commandes à côté (mesuré le 2026-11-03).
 * 2. **Défilement du libellé tronqué au survol.** Un titre de session long ne se lit pas ; il se
 *    devine. Le libellé ne défile que s'il **déborde réellement** : mesuré par différence
 *    `scrollWidth - clientWidth`, jamais supposé. Sinon un titre court oscillerait pour rien.
 * 3. **Infobulle dessinée** (`tip`), au survol **et au focus**, après un délai. Le délai évite
 *    qu'une infobulle traverse l'écran quand la souris passe ; le focus ouvre la même, sinon le
 *    clavier n'aurait pas l'information. `aria-describedby` la relie au bouton, `Échap` la ferme.
 */
export function Row(props: {
  leading?: JSX.Element
  label: string
  meta?: string
  trailing?: JSX.Element
  /** Commandes de la ligne, révélées au survol et au focus. */
  action?: JSX.Element
  /** Contenu de l'infobulle. Absent : pas d'infobulle dessinée (le `title` natif suffit). */
  tip?: JSX.Element
  active?: boolean
  disabled?: boolean
  /** Une action tourne : la ligne le montre et n'est pas actionnable. */
  busy?: boolean
  /** 0 = niveau projet, 1 = niveau session (indenté). */
  depth?: 0 | 1
  /** `aria-expanded` pour une ligne qui ouvre une liste. */
  expanded?: boolean
  /** Clé stable, posée sur le bouton : c'est par elle que les flèches retrouvent la ligne. */
  rowKey?: string
  /** Faux pour toutes les lignes sauf une : modèle ARIA des listes, un seul arrêt de tabulation. */
  tabbable?: boolean
  /** Infobulle **native** ; à réserver au cas où `tip` est absent (un chemin, une valeur brute). */
  title?: string
  /**
   * L'événement est transmis, et pas seulement l'intention : une ligne doit pouvoir distinguer un
   * clic **pointeur** d'une activation **clavier** (`event.detail > 0`), les deux n'ayant pas le
   * même effet sur le focus.
   */
  onClick?: (event: MouseEvent) => void
}) {
  const interactive = () => typeof props.onClick === "function" && !props.disabled
  const tipId = createUniqueId()

  const [overflowing, setOverflowing] = createSignal(false)
  const [tipOpen, setTipOpen] = createSignal(false)
  const [anchor, setAnchor] = createSignal({ top: 0, left: 0 })

  let row: HTMLDivElement | undefined
  let label: HTMLSpanElement | undefined
  let timer: number | undefined

  /**
   * Mesure le débordement et publie le déplacement à faire (`--shift`) : la largeur du texte moins
   * la place visible, plus une respiration de 12 px pour que la fin du titre ne colle pas au bord.
   */
  const measure = () => {
    if (!label) return
    const shift = label.scrollWidth - label.clientWidth
    setOverflowing(shift > 2)
    label.style.setProperty("--shift", `${Math.max(0, shift + 12)}px`)
    label.dataset.overflow = shift > 2 ? "true" : "false"
  }

  onMount(() => {
    measure()
    // La largeur du libellé change quand les commandes apparaissent : on remesure à chaque
    // redimensionnement plutôt que de figer une valeur prise au repos. `ResizeObserver` n'existe pas
    // sous jsdom : sans ce garde, tous les tests de ligne échoueraient sur une API d'affichage.
    if (typeof ResizeObserver !== "function") return
    const observer = new ResizeObserver(() => measure())
    if (label) observer.observe(label)
    if (row) observer.observe(row)
    onCleanup(() => observer.disconnect())
  })

  // Le texte ou la méta change (renommage, nouvelle session) : la mesure doit suivre.
  createEffect(() => {
    props.label
    props.meta
    queueMicrotask(measure)
  })

  /**
   * Un panneau ouvert commande la ligne : l'infobulle se tait.
   *
   * Constat du 2026-11-04 : après un clic sur « … », la bulle du titre réapparaissait sous le menu. Trois
   * chemins y menaient — le focus de la commande, le retour du pointeur depuis le panneau, et une
   * temporisation de 350 ms lancée avant le clic qui se déclenchait après. Les fermer un par un laissait
   * toujours une porte ; la règle est donc posée à l'endroit qui les couvre tous : **s'il existe un menu
   * ouvert dans le document, aucune bulle de ligne ne s'ouvre**, et une temporisation déjà lancée ne
   * s'ouvre pas non plus.
   */
  const menuOpen = () => document.querySelector('[role="menu"]') !== null

  const openTip = () => {
    if (!props.tip || !row || menuOpen()) return
    const rect = row.getBoundingClientRect()
    setAnchor({ top: rect.top, left: rect.right })
    timer = window.setTimeout(() => {
      if (!menuOpen()) setTipOpen(true)
    }, 350)
  }

  /**
   * Le focus d'une **commande** n'est pas le focus de la ligne.
   *
   * `onFocusIn` remonte depuis les descendants, donc cliquer le bouton « … » focalisait la queue et
   * rouvrait l'infobulle juste après la fermeture par le survol : le menu de la ligne s'ouvrait sous
   * une bulle qui expliquait la ligne (relevé le 2026-11-04). La bulle parle du **titre** ; on ne
   * l'ouvre donc que pour un focus dans le geste principal.
   */
  const openTipOnFocus = (event: FocusEvent) => {
    const target = event.target as HTMLElement | null
    if (target && target.closest(".ui-row-tail")) return
    openTip()
  }

  const closeTip = () => {
    window.clearTimeout(timer)
    setTipOpen(false)
  }

  onCleanup(() => window.clearTimeout(timer))

  /**
   * La queue — `trailing` et `action` — est lue **une seule fois**.
   *
   * Un accesseur JSX **crée** son composant à chaque lecture. `Show when={props.trailing || props.action}`
   * en faisait donc une première instance pour savoir s'il fallait la queue, puis `{props.action}` une
   * seconde pour l'afficher. La première n'était jamais posée dans la page mais elle vivait bel et bien,
   * et son `Portal` s'ajoutait à `document.body` : mesuré le 2026-11-10 sur le rail réel, **deux** menus
   * « Confirm deleting … » empilés au même pixel. Le `pointerdown` de « Confirm delete » refermait alors
   * les deux panneaux (`onConfirm()` → plus aucun menu) avant que le `click` n'arrive : la suppression
   * n'était jamais demandée au serveur, aucun `DELETE /session/<id>` ne partait. Une mémoïsation rend la
   * même instance aux deux lectures, et la recrée d'un bloc quand une dépendance change.
   */
  const tail = createMemo(() => ({ trailing: props.trailing, action: props.action }))

  /**
   * Le nom accessible est **composé explicitement** : sans lui, il vaut le texte concaténé des
   * enfants — relevé « New session38m », libellé et âge collés sans séparateur.
   */
  const accessibleName = () => {
    const parts = [props.label]
    if (props.busy) parts.push("in progress")
    if (props.meta) parts.push(props.meta)
    return parts.join(", ")
  }

  return (
    <div
      ref={row}
      class="ui-row"
      classList={{
        "is-active": props.active,
        "is-disabled": props.disabled,
        "is-nested": props.depth === 1,
        "is-interactive": interactive(),
        "is-overflowing": overflowing(),
        "is-busy": props.busy === true,
      }}
      onMouseEnter={openTip}
      onMouseLeave={closeTip}
      onFocusIn={openTipOnFocus}
      onFocusOut={closeTip}
      onKeyDown={(event) => {
        if (event.key === "Escape") closeTip()
      }}
    >
      <button
        class="ui-row-main"
        type="button"
        data-row-key={props.rowKey}
        tabindex={interactive() ? (props.tabbable === false ? -1 : 0) : undefined}
        disabled={!interactive()}
        aria-label={accessibleName()}
        aria-describedby={tipOpen() ? tipId : undefined}
        aria-current={props.active ? "true" : undefined}
        aria-expanded={props.expanded === undefined ? undefined : props.expanded ? "true" : "false"}
        aria-busy={props.busy ? "true" : undefined}
        title={props.tip ? undefined : props.title}
        onClick={(event) => props.onClick?.(event)}
      >
        <Show when={props.leading}>
          <span class="ui-row-leading">{props.leading}</span>
        </Show>
        <span ref={label} class="ui-row-label">
          {/* Le texte est dans un élément **interne** : c'est lui qu'on translate pour le défilement.
              Translater le cadre lui-même déplacerait aussi sa zone de découpe, et rien ne défilerait. */}
          <span class="ui-row-label-text">{props.label}</span>
        </span>
        <Show when={props.busy}>
          <GlyphSpinner class="ui-row-live" label={`${props.label} — in progress`} />
        </Show>
        <Show when={props.meta}>
          <span class="ui-row-meta">{props.meta}</span>
        </Show>
      </button>

      <Show when={tail().trailing || tail().action}>
        {/* Les commandes **éteignent l'infobulle**, au survol comme au clic. Le survol seul ne suffisait
            pas : une bulle déjà ouverte par le passage sur le texte restait affichée pendant qu'on
            cliquait, et le menu s'ouvrait dessous. Le clic ferme donc aussi, avant même que le panneau
            n'existe.
            Sortir de la queue la rallume, avec le même délai : on est revenu sur le texte, qui est ce que
            la bulle explique. */}
        <span
          class="ui-row-tail"
          onMouseEnter={closeTip}
          onMouseLeave={openTip}
          onMouseDown={closeTip}
          onClick={closeTip}
        >
          {tail().trailing}
          {tail().action}
        </span>
      </Show>

      <Show when={tipOpen() && props.tip}>
        {/* **Portail obligatoire.** L'infobulle est en `position: fixed`, mais un descendant d'un
            conteneur qui défile reste compté dans son débordement : mesuré le 2026-11-03, la bulle
            ajoutait 280 px de débordement horizontal à `.rail-body`, donc une barre de défilement
            juste au-dessus du pied du rail, visible au survol. Rendue dans `document.body`, elle
            n'appartient plus à aucun conteneur défilant. */}
        <Portal>
          <div
            class="ui-tip"
            role="tooltip"
            id={tipId}
            style={{ top: `${anchor().top}px`, left: `${anchor().left + 8}px` }}
          >
            {props.tip}
          </div>
        </Portal>
      </Show>
    </div>
  )
}
