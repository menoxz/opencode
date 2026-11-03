import type { JSX } from "solid-js"

/**
 * `Button` — la commande de l'interface (contrat des composants, primitive « Button »).
 *
 * Elle existe parce que la même commande était déjà écrite deux fois avec deux jeux de valeurs : le
 * bouton de la sidebar (`rail-new`) et l'action d'un écran vide. Deux boutons, deux hauteurs, deux
 * rayons — c'est exactement le mécanisme qui a produit 61 rayons littéraux avant ADR-011.
 *
 * Deux variantes, pas plus :
 *  - `primary` : une surface, un cran de ton au-dessus du fond, un filet. C'est l'action qu'on fait
 *    rarement et qu'on veut trouver sans la chercher ;
 *  - `quiet` : du texte, aucun fond au repos. C'est l'action secondaire ; elle prend un fond au
 *    survol, sinon elle ne se distingue pas d'une étiquette.
 *
 * Aucun accent chromatique : le seul ton coloré de l'interface est réservé à l'erreur (ADR-013).
 */
export function Button(props: {
  children: JSX.Element
  /** Pictogramme de tête, de `ui/icons`. */
  icon?: JSX.Element
  variant?: "primary" | "quiet"
  type?: "button" | "submit"
  disabled?: boolean
  title?: string
  /** Occupe la largeur disponible : utile dans une colonne de navigation. */
  block?: boolean
  onClick?: () => void
}) {
  return (
    <button
      class="ui-button"
      classList={{
        "is-primary": (props.variant ?? "primary") === "primary",
        "is-quiet": props.variant === "quiet",
        "is-block": props.block,
      }}
      type={props.type ?? "button"}
      disabled={props.disabled}
      title={props.title}
      onClick={() => props.onClick?.()}
    >
      {props.icon}
      <span class="ui-button-label">{props.children}</span>
    </button>
  )
}
