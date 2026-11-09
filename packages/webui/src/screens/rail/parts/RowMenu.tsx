import { Show, createEffect, createSignal } from "solid-js"
import { Icon } from "../../../ui/icons"
import { MENU_GAP, Menu, type MenuItem } from "../../../ui/menu"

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
 *
 * `autoOpen` sert au **deuxième temps** d'une commande destructive : choisir « Delete » ne supprime
 * rien, il rouvre le même menu sur « Confirm deleting … » et « Cancel ». La confirmation vit donc
 * dans le menu, et non plus en boutons posés sur la ligne — où elle déplaçait le titre.
 */
export function RowMenu(props: {
  /** Nom accessible du déclencheur, et du panneau : « Actions for opencode-fork ». */
  label: string
  items: MenuItem[]
  /** Ouvre le panneau dès le montage et à chaque bascule : porte le deuxième temps d'une commande. */
  autoOpen?: boolean
  /**
   * Reçoit le bouton déclencheur. Un appelant qui rouvre un panneau ailleurs en a besoin comme ancre :
   * c'est **ce bouton** qui porte la position de la ligne, et c'est à côté de lui que la suite doit
   * s'afficher. Mesure du 2026-11-09 : ancrée sur l'item du menu, la confirmation atterrissait à
   * `left: 467` dans une zone de contenu, alors que la ligne tient jusqu'à `left: 258`.
   */
  onTrigger?: (element: HTMLButtonElement | undefined) => void
}) {
  const [anchor, setAnchor] = createSignal<{ top: number; left: number }>()
  let trigger: HTMLButtonElement | undefined

  const open = () => anchor() !== undefined

  /**
   * Le panneau s'ouvre **à droite** du déclencheur, aligné sur son haut : c'est le côté libre dans une
   * colonne étroite, et le menu ne recouvre donc jamais la ligne qu'il commande.
   *
   * La dernière position mesurée est **retenue** : au deuxième temps d'une commande, le menu est rouvert
   * par `autoOpen` alors que le bouton vient d'être remplacé, et sa mesure peut être nulle. Sans cette
   * mémoire, le panneau s'ancrait en haut à gauche de la fenêtre — à l'autre bout de l'écran de la ligne
   * qu'il concerne (relevé sur une capture le 2026-11-04). La position d'avant est la bonne : c'est le
   * même bouton, sur la même ligne.
   */
  let lastAnchor: { top: number; left: number } | undefined

  const place = () => {
    if (!trigger) return
    const rect = trigger.getBoundingClientRect()
    // Une mesure non nulle est la seule qui dit où est le bouton ; elle est retenue. Une mesure nulle
    // (bouton pas encore posé) laisse jouer la dernière connue, et à défaut la position calculée — un
    // panneau qui ne s'ouvre pas du tout serait pire qu'un panneau mal placé.
    if (rect.width > 0 || rect.height > 0) lastAnchor = { top: rect.top, left: rect.right + MENU_GAP }
    setAnchor(lastAnchor ?? { top: rect.top, left: rect.right + MENU_GAP })
  }

  createEffect(() => {
    if (props.autoOpen) place()
  })

  return (
    <>
      <button
        ref={(element) => {
          trigger = element
          props.onTrigger?.(element)
        }}
        class="rail-row-action"
        type="button"
        aria-label={props.label}
        aria-haspopup="menu"
        aria-expanded={open() ? "true" : "false"}
        onClick={(event) => {
          event.stopPropagation()
          place()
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
