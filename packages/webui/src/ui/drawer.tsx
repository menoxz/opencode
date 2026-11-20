import { Show, createEffect, onCleanup } from "solid-js"
import type { JSX } from "solid-js"
import { markFocusRestored } from "./overlay"

/**
 * `Drawer` — le panneau latéral droit, et la seule primitive qui puisse **refuser de se fermer**.
 *
 * Pourquoi une primitive neuve plutôt qu'une variante de `Sheet` : `Sheet` *doit* fermer sur `Échap`
 * et sur le voile, c'est son contrat (`ui/sheet.tsx`). Une décision non résolue ne doit pas se fermer
 * — sans quoi l'utilisateur peut escamoter la question et l'agent reste bloqué sans surface. Deux
 * contrats de fermeture opposés ne sont pas deux tailles du même composant.
 *
 * Ce que la primitive garantit :
 * - un panneau collé au bord droit, `role="dialog"` et `aria-modal="true"` ;
 * - le focus entre dans le panneau, la tabulation y est **piégée**, et le focus **revient à
 *   l'ouvreur** à la fermeture ;
 * - `dismissable` faux : ni `Échap`, ni le clic sur le voile, ni un bouton de fermeture ne ferment.
 *
 * Le focus initial va au **panneau**, pas à sa première commande : dans un tiroir de décision, la
 * première commande accorde un droit, et un `Entrée` réflexe ne doit pas l'accorder.
 */
export type DrawerSize = "sm" | "md"

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

export function Drawer(props: {
  open: boolean
  title: string
  onClose: () => void
  /** Faux : `Échap`, le voile et le bouton de fermeture sont sans effet. Vrai par défaut. */
  dismissable?: boolean
  children?: JSX.Element
  footer?: JSX.Element
  size?: DrawerSize
  /** Classe de l'appelant : elle **ajoute** une mise en page, jamais une surface. */
  class?: string
}) {
  let panel: HTMLDivElement | undefined

  const dismissable = () => props.dismissable !== false
  const focusables = () => [...(panel?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])]

  createEffect(() => {
    if (!props.open) return
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : undefined

    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        // Le voile et `Échap` obéissent à la même règle : un panneau non refermable ne répond ni à
        // l'un ni à l'autre, et `preventDefault` empêche le geste d'atteindre la page derrière.
        event.preventDefault()
        if (dismissable()) props.onClose()
        return
      }
      if (event.key !== "Tab") return
      const items = focusables()
      if (items.length === 0) return
      const first = items[0]
      const last = items[items.length - 1]
      // Le piège : sans lui, la tabulation sort du tiroir et va modifier la page derrière.
      if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      } else if (event.shiftKey && (document.activeElement === first || document.activeElement === panel)) {
        event.preventDefault()
        last.focus()
      }
    }

    document.addEventListener("keydown", onKey)
    queueMicrotask(() => panel?.focus())

    onCleanup(() => {
      document.removeEventListener("keydown", onKey)
      // Marqué avant la restitution : le focus qui revient n'est pas une demande de lire une infobulle.
      markFocusRestored()
      opener?.focus()
    })
  })

  return (
    <Show when={props.open}>
      <div
        class="ui-drawer-scrim"
        onMouseDown={(event) => {
          // Le voile ne ferme que s'il est refermable, et seulement sur un clic **hors** du panneau.
          if (event.target === event.currentTarget && dismissable()) props.onClose()
        }}
      >
        <div
          ref={panel}
          class={["ui-drawer", props.class].filter(Boolean).join(" ")}
          classList={{ "is-sm": props.size === "sm" }}
          role="dialog"
          aria-modal="true"
          aria-label={props.title}
          tabIndex={-1}
        >
          <header class="ui-drawer-head">
            <h2 class="ui-drawer-title">{props.title}</h2>
            <Show when={dismissable()}>
              <button class="ui-drawer-close" aria-label="Close" onClick={() => props.onClose()}>
                ✕
              </button>
            </Show>
          </header>
          <div class="ui-drawer-body">{props.children}</div>
          <Show when={props.footer}>
            <footer class="ui-drawer-foot">{props.footer}</footer>
          </Show>
        </div>
      </div>
    </Show>
  )
}
