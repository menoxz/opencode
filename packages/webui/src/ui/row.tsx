import { Show } from "solid-js"
import type { JSX } from "solid-js"
import { Spinner } from "./spinner"

/**
 * `Row` — une ligne de liste (contrat §6).
 *
 * **Structure revue le 2026-11-03**, et c'est une correction d'accessibilité, pas un goût : la ligne
 * portait `role="button"` et **contenait** les boutons d'action (renommer, supprimer, copier). Relevé
 * dans l'arbre d'accessibilité, le nom de la ligne valait alors « New session 34m Delete? Confirm
 * deleting New session Cancel » — la concaténation de tout ce qu'elle contient. Des boutons dans un
 * bouton sont invalides, et le nom devient illisible.
 *
 * D'où deux éléments frères : un vrai `<button>` pour le **geste principal** (ouvrir la ligne), et les
 * commandes à côté. Le bouton est natif, donc `Entrée`/`Espace`, le focus et la désactivation
 * fonctionnent sans code ; les commandes ne sont plus des enfants du geste principal.
 *
 * Le reste du contrat est inchangé : `leading` · libellé tronqué · `meta` à droite · `trailing` ·
 * `action`, et une hauteur qui ne change jamais au survol.
 */
export function Row(props: {
  leading?: JSX.Element
  label: string
  meta?: string
  trailing?: JSX.Element
  /** Commandes de la ligne, révélées au survol et au focus. */
  action?: JSX.Element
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
  title?: string
  onClick?: () => void
}) {
  const interactive = () => typeof props.onClick === "function" && !props.disabled

  /**
   * Le nom accessible est **composé explicitement**. Sans lui, il vaut le texte concaténé des enfants :
   * relevé le 2026-11-03, « New session38m » — libellé et âge collés, sans séparateur. Un lecteur
   * d'écran doit entendre deux informations distinctes, et savoir qu'une action tourne.
   */
  const accessibleName = () => {
    const parts = [props.label]
    if (props.busy) parts.push("in progress")
    if (props.meta) parts.push(props.meta)
    return parts.join(", ")
  }

  return (
    <div
      class="ui-row"
      classList={{
        "is-active": props.active,
        "is-disabled": props.disabled,
        "is-nested": props.depth === 1,
        "is-interactive": interactive(),
      }}
    >
      <button
        class="ui-row-main"
        type="button"
        data-row-key={props.rowKey}
        tabindex={interactive() ? (props.tabbable === false ? -1 : 0) : undefined}
        disabled={!interactive()}
        aria-label={accessibleName()}
        aria-current={props.active ? "true" : undefined}
        aria-expanded={props.expanded === undefined ? undefined : props.expanded ? "true" : "false"}
        aria-busy={props.busy ? "true" : undefined}
        title={props.title}
        onClick={() => props.onClick?.()}
      >
        <Show when={props.leading}>
          <span class="ui-row-leading">{props.leading}</span>
        </Show>
        <span class="ui-row-label">{props.label}</span>
        <Show when={props.busy}>
          <Spinner label={`${props.label} — in progress`} />
        </Show>
        <Show when={props.meta}>
          <span class="ui-row-meta">{props.meta}</span>
        </Show>
      </button>

      <Show when={props.trailing || props.action}>
        <span class="ui-row-tail">
          {props.trailing}
          {props.action}
        </span>
      </Show>
    </div>
  )
}
