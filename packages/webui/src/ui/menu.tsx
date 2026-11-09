import { For, createEffect, onCleanup, onMount } from "solid-js"
import { Portal } from "solid-js/web"
import { Icon, type IconName } from "./icons"

/**
 * `Menu` — la feuille de commandes d'une ligne (contrat §10).
 *
 * Trois défauts qu'il ferme, tous mesurés sur le rail :
 *
 * 1. **Des commandes qui poussent le libellé.** Quatre boutons au survol d'un dossier laissaient
 *    72 px pour le nom ; le panneau rend cette place à la ligne, et le « … » n'en prend qu'une.
 * 2. **Un menu qui sort de l'écran.** Le placement borne le panneau à la fenêtre et le retourne
 *    au-dessus de la ligne quand il n'y a pas la place dessous.
 * 3. **Un menu qui perd le clavier.** Ouvert, il donne le focus à sa première commande ; fermé par
 *    `Échap` ou par un choix, il le **rend au déclencheur** — sinon la tabulation repart du début du
 *    document. Fermé par un clic ailleurs, il ne le reprend pas : voler le focus de là où
 *    l'utilisateur vient de cliquer serait pire que le perdre.
 */
export type MenuItem = {
  label: string
  icon: IconName
  /** Couleur d'alerte réservée à ce qui défait. */
  danger?: boolean
  /**
   * L'événement du clic est transmis : une commande qui rouvre un panneau a besoin de savoir **d'où**
   * on l'a choisie. Relevé le 2026-11-09 : la confirmation de suppression s'affichait à `top: 0` alors
   * que la ligne cliquée était à `top: 226` — l'ancre était le déclencheur, mesuré au mauvais moment,
   * et le panneau se rabattait en haut à gauche de la fenêtre.
   */
  onSelect: (event: MouseEvent) => void
}

/** Largeur du panneau : publiée pour que l'appelant aligne son bord droit sur le déclencheur. */
export const MENU_WIDTH = 208
/** Écart entre le déclencheur et le panneau. */
export const MENU_GAP = 4
/** Marge de sécurité au bord de la fenêtre. */
const MENU_INSET = 8
/** Hauteur d'une commande, servie au retournement vertical avant le premier rendu. */
const ITEM_HEIGHT = 40

export function Menu(props: {
  /** Nom accessible du panneau : « Actions for opencode-fork ». */
  label: string
  /** Coin supérieur gauche visé, en coordonnées de fenêtre. */
  anchor: { top: number; left: number }
  items: MenuItem[]
  /** Élément à qui rendre le focus à la fermeture. */
  trigger?: HTMLElement
  onClose: () => void
}) {
  let panel: HTMLDivElement | undefined

  const entries = () => [...(panel?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])]

  const place = () => {
    const height = props.items.length * ITEM_HEIGHT + MENU_INSET
    const left = Math.min(
      Math.max(MENU_INSET, props.anchor.left),
      Math.max(MENU_INSET, window.innerWidth - MENU_WIDTH - MENU_INSET),
    )
    const top =
      props.anchor.top + height > window.innerHeight - MENU_INSET
        ? Math.max(MENU_INSET, props.anchor.top - height - MENU_GAP * 2)
        : props.anchor.top
    return { top, left }
  }

  const close = (returnFocus: boolean) => {
    const trigger = props.trigger
    props.onClose()
    if (returnFocus && trigger?.isConnected) queueMicrotask(() => trigger.focus())
  }

  onMount(() => {
    /**
     * `capture` n'est pas décoratif : la ligne et ses boutons arrêtent la propagation de leurs clics,
     * donc un écouteur en phase de bouillonnement ne verrait jamais un clic posé sur le rail, et le
     * menu resterait ouvert par-dessus la page.
     */
    const onPointerDown = (event: PointerEvent) => {
      if (panel?.contains(event.target as Node)) return
      close(false)
    }
    window.addEventListener("pointerdown", onPointerDown, true)
    onCleanup(() => window.removeEventListener("pointerdown", onPointerDown, true))
  })

  createEffect(() => queueMicrotask(() => entries()[0]?.focus()))

  const step = (delta: number) => {
    const list = entries()
    if (list.length === 0) return
    const index = list.indexOf(document.activeElement as HTMLElement)
    list[(index + delta + list.length) % list.length].focus()
  }

  return (
    <Portal>
      <div
        ref={panel}
        class="ui-menu"
        role="menu"
        aria-label={props.label}
        style={{ top: `${place().top}px`, left: `${place().left}px` }}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault()
            close(true)
          } else if (event.key === "ArrowDown") {
            event.preventDefault()
            step(1)
          } else if (event.key === "ArrowUp") {
            event.preventDefault()
            step(-1)
          } else if (event.key === "Home") {
            event.preventDefault()
            entries()[0]?.focus()
          } else if (event.key === "End") {
            event.preventDefault()
            entries()[entries().length - 1]?.focus()
          } else if (event.key === "Tab") {
            // Le menu se referme et la tabulation continue sa route : un panneau ne piège pas le clavier.
            close(false)
          }
        }}
      >
        <For each={props.items}>
          {(item) => (
            <button
              class="ui-menu-item"
              classList={{ "is-danger": item.danger }}
              type="button"
              role="menuitem"
              onClick={(event) => {
                // L'événement remonte à la commande : c'est lui qui porte la position du clic, donc
                // l'ancre d'un panneau de confirmation rouvert depuis cette entrée.
                item.onSelect(event)
                close(true)
              }}
            >
              <Icon name={item.icon} size={16} />
              <span class="ui-menu-label">{item.label}</span>
            </button>
          )}
        </For>
      </div>
    </Portal>
  )
}
