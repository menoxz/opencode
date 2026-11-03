import { Show, createSignal } from "solid-js"
import { Icon } from "../../../ui/icons"
import { MENU_GAP, MENU_WIDTH, Menu, type MenuItem } from "../../../ui/menu"

/**
 * `RowMenu` — le bouton « … » d'une ligne, et le menu qu'il ouvre.
 *
 * Il existe parce qu'un dossier porte maintenant **quatre** commandes (restreindre, copier le chemin,
 * archiver, restaurer) : à quatre icônes, le nom du dossier n'avait plus la place de se lire, et le
 * survol faisait danser trois boutons sous le curseur. Une seule icône stable dit « il y a des
 * commandes ici » ; le menu les nomme en toutes lettres.
 *
 * Le bouton reste dans le créneau `action` de `ui/Row` : mêmes règles que les autres commandes de
 * ligne (place réservée, apparition au survol **et** au focus clavier, arrêt de propagation).
 */
export function RowMenu(props: {
  /** Nom accessible du déclencheur, et du panneau : « Actions for opencode-fork ». */
  label: string
  items: MenuItem[]
}) {
  const [anchor, setAnchor] = createSignal<{ top: number; left: number }>()
  let trigger: HTMLButtonElement | undefined

  const open = () => anchor() !== undefined

  return (
    <>
      <button
        ref={trigger}
        class="rail-row-action"
        type="button"
        title={props.label}
        aria-label={props.label}
        aria-haspopup="menu"
        aria-expanded={open() ? "true" : "false"}
        onClick={(event) => {
          event.stopPropagation()
          const rect = event.currentTarget.getBoundingClientRect()
          // Le panneau s'aligne sur le bord **droit** du déclencheur : c'est le côté vers lequel il
          // s'ouvre dans une colonne étroite, et c'est ce qui évite qu'il recouvre le nom du dossier.
          setAnchor({ top: rect.bottom + MENU_GAP, left: rect.right - MENU_WIDTH })
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") event.stopPropagation()
        }}
      >
        <Icon name="more" size={18} />
      </button>

      <Show when={anchor()}>
        {(at) => (
          <Menu
            label={props.label}
            anchor={at()}
            items={props.items}
            trigger={trigger}
            onClose={() => setAnchor()}
          />
        )}
      </Show>
    </>
  )
}
