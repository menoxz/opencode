import { Show } from "solid-js"
import type { JSX } from "solid-js"
import { Spinner } from "./spinner"

/**
 * `Row` — une ligne de liste (contrat des composants §6, et seule primitive structurellement
 * nécessaire à la sidebar).
 *
 * Elle sert trois densités — une session, un outil, le compte — avec **une seule** structure :
 * `leading` · `label` tronqué · `meta` alignée à droite · `trailing` (état) · `action` révélée au
 * survol. C'est ce qui garantit que la sidebar ne réinvente pas trois lignes différentes.
 *
 * Trois décisions de la revue de qualité sont encodées ici plutôt que laissées à l'appelant :
 *  - **la hauteur ne change pas au survol** : l'`action` occupe sa place en opacité, jamais en
 *    `display`. Sans cela la ligne saute sous le curseur — mesuré sur l'ancienne interface ;
 *  - **l'état actif se marque par le fond et la graisse**, jamais par une teinte : l'accent
 *    chromatique est réservé à l'erreur (ADR-013, contrat CSS) ;
 *  - **« en cours » est un `Spinner`**, pas un point de couleur (décision 1 validée).
 *
 * Clavier : une ligne cliquable est un bouton (`role`, `tabindex`, Entrée et Espace). Le focus est
 * visible par le filet de gauche ; la tabulation n'est jamais piégée.
 */
export function Row(props: {
  /** Icône ou marqueur d'appartenance. */
  leading?: JSX.Element
  label: string
  /** Métadonnée alignée à droite : temps relatif, nombre, état court. */
  meta?: string
  /** Emplacement d'état permanent (spinner d'activité). */
  trailing?: JSX.Element
  /** Action révélée au survol et au focus — sa place est réservée. */
  action?: JSX.Element
  active?: boolean
  disabled?: boolean
  /** Une action est en cours sur cette ligne. */
  busy?: boolean
  /** 0 = niveau projet, 1 = niveau session (indenté de 12 px). */
  depth?: 0 | 1
  /**
   * Une ligne qui **ouvre** quelque chose expose son état d'ouverture : `aria-expanded`. Sans cela,
   * un lecteur d'écran annonce « bouton, opencode-fork » sans jamais dire si les sessions dessous
   * sont dépliées — et l'information n'existe alors que pour ceux qui voient la flèche.
   */
  expanded?: boolean
  /** Infobulle native, pour le texte tronqué. */
  title?: string
  onClick?: () => void
}) {
  const interactive = () => !props.disabled && typeof props.onClick === "function"

  return (
    <div
      class="ui-row"
      classList={{
        "is-active": props.active,
        "is-disabled": props.disabled,
        "is-interactive": interactive(),
        "is-nested": props.depth === 1,
      }}
      role={interactive() ? "button" : undefined}
      tabindex={interactive() ? 0 : undefined}
      aria-current={props.active ? "true" : undefined}
      aria-expanded={props.expanded === undefined ? undefined : props.expanded ? "true" : "false"}
      aria-disabled={props.disabled ? "true" : undefined}
      title={props.title}
      onClick={() => {
        if (interactive()) props.onClick?.()
      }}
      onKeyDown={(event) => {
        if (!interactive()) return
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault()
          props.onClick?.()
        }
      }}
    >
      <Show when={props.leading}>
        <span class="ui-row-leading">{props.leading}</span>
      </Show>

      <span class="ui-row-label">{props.label}</span>

      <Show when={props.meta}>
        <span class="ui-row-meta">{props.meta}</span>
      </Show>

      <Show when={props.busy}>
        <span class="ui-row-trailing">
          <Spinner />
        </span>
      </Show>

      <Show when={props.trailing}>
        <span class="ui-row-trailing">{props.trailing}</span>
      </Show>

      <Show when={props.action}>
        <span class="ui-row-action">{props.action}</span>
      </Show>
    </div>
  )
}
