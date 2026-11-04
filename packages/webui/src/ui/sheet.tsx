import { Show, createEffect, onCleanup } from "solid-js"
import { markFocusRestored } from "./overlay"
import type { JSX } from "solid-js"

/**
 * `Sheet` — la feuille modale (contrat des composants §2), et le remplacement de quatre
 * implémentations : `SettingsSheet` (19 classes `sheet`), `PermissionSheet`, `QuestionSheet`,
 * `FolderBrowser`. Chacune avait son voile, son cadre et sa fermeture ; aucune ne piégeait la
 * tabulation, et une seule gérait le défilement du corps.
 *
 * Frontière : une feuille interrompt une décision (permission, question, réglages) ou porte un
 * parcours court. Jamais pour du contenu qu'on peut lire en place — une infobulle ou un détail replié
 * n'est pas une feuille.
 *
 * Ce que la primitive garantit, et qu'aucune des quatre ne garantissait :
 * - `role="dialog"` et `aria-modal="true"` ;
 * - le focus entre dans la feuille à l'ouverture, **et revient à l'ouvreur** à la fermeture ;
 * - `Échap` ferme ;
 * - la tabulation est **piégée** tant que la feuille est ouverte ;
 * - seul le corps défile : l'en-tête et le pied restent visibles.
 */
export type SheetSize = "sm" | "md" | "lg"

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

export function Sheet(props: {
  open: boolean
  title: string
  onClose: () => void
  children?: JSX.Element
  footer?: JSX.Element
  size?: SheetSize
  /** Le corps ne pose pas de marge : la surface monte sa propre mise en page (réglages). */
  flush?: boolean
  /**
   * Sélecteur de l'élément qui reçoit le focus à l'ouverture, dans le corps de la feuille.
   *
   * Sans lui, c'est le **premier** élément focusable qui le reçoit — soit le bouton de fermeture, en
   * tête de l'en-tête. Une feuille dont le corps commence par un champ de saisie s'ouvrait donc avec
   * le focus sur la croix, et il fallait cliquer le champ avant de taper. Mesuré le 2026-11-03 sur
   * la feuille de dossier.
   */
  initialFocus?: string
  /** Classe de l'appelant : elle **ajoute** des règles de mise en page, jamais une surface. */
  class?: string
}) {
  let panel: HTMLDivElement | undefined

  const focusables = () => [...(panel?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])]

  createEffect(() => {
    if (!props.open) return
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : undefined

    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault()
        props.onClose()
        return
      }
      if (event.key !== "Tab") return
      const items = focusables()
      if (items.length === 0) return
      const first = items[0]
      const last = items[items.length - 1]
      // Le piège : sans lui, la tabulation sort de la feuille et va modifier la page derrière.
      if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      } else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      }
    }

    document.addEventListener("keydown", onKey)
    queueMicrotask(() => {
      const preferred = props.initialFocus ? panel?.querySelector<HTMLElement>(props.initialFocus) : null
      ;(preferred ?? focusables()[0])?.focus()
    })

    onCleanup(() => {
      document.removeEventListener("keydown", onKey)
      // Marqué **avant** la restitution : le focus revient à l'ouvreur, et ce focus n'est pas une
      // demande de lire son infobulle. Les infobulles se taisent pendant la fenêtre courte qui suit.
      markFocusRestored()
      opener?.focus()
    })
  })

  return (
    <Show when={props.open}>
      <div
        class="ui-scrim"
        onMouseDown={(event) => {
          // Fermer sur le voile seulement : un clic dans la feuille ne doit pas la fermer.
          if (event.target === event.currentTarget) props.onClose()
        }}
      >
        <div
          ref={panel}
          class={["ui-sheet", props.class].filter(Boolean).join(" ")}
          classList={{
            "is-sm": props.size === "sm",
            "is-lg": props.size === "lg",
          }}
          role="dialog"
          aria-modal="true"
          aria-label={props.title}
        >
          <header class="ui-sheet-head">
            <h2 class="ui-sheet-title">{props.title}</h2>
            <button class="ui-sheet-close" aria-label="Close" onClick={() => props.onClose()}>
              ✕
            </button>
          </header>
          <div class="ui-sheet-body" classList={{ "is-flush": props.flush }}>{props.children}</div>
          <Show when={props.footer}>
            <footer class="ui-sheet-foot">{props.footer}</footer>
          </Show>
        </div>
      </div>
    </Show>
  )
}
