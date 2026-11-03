import { Icon, type IconName } from "../../../ui/icons"

/**
 * `RowAction` — une commande discrète attachée à une ligne du rail.
 *
 * Elle vit dans le créneau `action` de `ui/Row`, qui garde sa place en opacité et n'apparaît qu'au
 * survol **ou au focus clavier** (`:focus-within`) : la ligne ne bouge donc jamais sous le curseur, et
 * l'action reste atteignable sans souris.
 *
 * Trois exigences tenues ici plutôt que dans chaque appelant :
 *  - **un nom accessible** obligatoire (`label`) : une icône seule n'est pas une étiquette ;
 *  - **arrêt de propagation** : cliquer « supprimer » sur une ligne ne doit pas ouvrir la session ;
 *  - **état occupé** : pendant une écriture, la commande se désactive au lieu d'accepter un double
 *    clic — c'est ce qui évite deux `PATCH` pour un renommage.
 */
export function RowAction(props: {
  icon: IconName
  label: string
  /** Libellé de l'infobulle ; par défaut, le nom accessible. */
  title?: string
  danger?: boolean
  busy?: boolean
  onClick: () => void
}) {
  return (
    <button
      class="rail-row-action"
      classList={{ "is-danger": props.danger }}
      type="button"
      title={props.title ?? props.label}
      aria-label={props.label}
      disabled={props.busy}
      onClick={(event) => {
        event.stopPropagation()
        props.onClick()
      }}
      onKeyDown={(event) => {
        // Sans cela, `Entrée` sur la commande déclenche aussi la ligne qui la contient.
        if (event.key === "Enter" || event.key === " ") event.stopPropagation()
      }}
    >
      {/* 18 px, le cran par défaut des icônes du rail : à 16, la commande se lisait plus petite que
          l'icône du dossier qu'elle accompagne, alors qu'elle fait la même taille de tracé. */}
      <Icon name={props.icon} size={18} />
    </button>
  )
}
