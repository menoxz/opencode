import { Show, createSignal } from "solid-js"
import type { SessionEntry } from "../model"
import { MENU_GAP, Menu, type MenuItem } from "../../../ui/menu"
import { RowMenu } from "./RowMenu"

/**
 * `SessionMenu` — les commandes d'une session, derrière un seul bouton « … ».
 *
 * Elles étaient trois icônes posées sur la ligne, révélées au survol (état du 2026-11-03). Deux coûts
 * mesurés : le titre se resserrait de leur largeur au moment où on le visait, et la suppression en deux
 * temps affichait « Delete? » **dans** la ligne, poussant encore le texte.
 *
 * **La confirmation est un menu à part, ancré sur le clic** (correctif du 2026-11-09). La version
 * précédente rouvrait le **même** `RowMenu` via `autoOpen` : `Menu` appelle `onSelect()` puis `close()`,
 * et ce `close` remettait l'ancre à rien — mesuré sur la page, la confirmation s'affichait à `top: 0`
 * alors que la ligne concernée était à `top: 226`, c'est-à-dire au coin de la fenêtre, très loin du
 * geste. Un panneau distinct n'a pas ce conflit : il naît avec son ancre et meurt avec elle.
 *
 * L'ancre est le rectangle de l'**entrée « Delete » cliquée**, pas le bouton « … » : c'est l'endroit que
 * l'utilisateur vient de viser, et le seul qui réponde à « à côté du clic ».
 */
export function SessionMenu(props: {
  session: SessionEntry
  /** Le deuxième temps est armé pour cette session : `Delete` a été choisi, rien n'est encore détruit. */
  confirming: boolean
  /** Arme (`id`) ou désarme (`undefined`) la confirmation. */
  onConfirm: (id?: string) => void
  onRename: (id: string) => void
  onDelete: (id: string) => void
  onCopy: (value: string, label: string) => void
}) {
  /** Ancre de la confirmation : le rectangle de l'entrée qui vient d'être cliquée. */
  const [confirmAnchor, setConfirmAnchor] = createSignal<{ top: number; left: number }>()

  const confirmItems = (): MenuItem[] => [
    {
      icon: "trash",
      label: "Confirm delete",
      danger: true,
      onSelect: () => {
        props.onConfirm()
        props.onDelete(props.session.id)
      },
    },
    { icon: "back", label: "Cancel", onSelect: () => props.onConfirm() },
  ]

  const items = (): MenuItem[] => {
    const { session } = props
    const list: MenuItem[] = []

    // Une session occupée refuse les deux écritures : deux écritures concurrentes sur la même session
    // n'ont pas de sens. Copier le lien reste offert — c'est une lecture.
    if (!session.busy) {
      list.push({
        icon: "pencil",
        label: "Rename",
        onSelect: () => {
          props.onConfirm()
          props.onRename(session.id)
        },
      })
      list.push({
        icon: "trash",
        label: "Delete",
        danger: true,
        onSelect: (event) => {
          // Le rectangle de l'entrée cliquée : la confirmation s'ouvre à côté de la commande choisie.
          const clicked = event.currentTarget as HTMLElement | null
          const rect = clicked?.getBoundingClientRect()
          setConfirmAnchor(rect ? { top: rect.top, left: rect.right + MENU_GAP } : undefined)
          props.onConfirm(session.id)
        },
      })
    }
    list.push({
      icon: "copy",
      label: "Copy link",
      onSelect: () => props.onCopy(`#/s/${session.id}`, "Session link copied"),
    })
    return list
  }

  return (
    <>
      <RowMenu label={`Actions for ${props.session.title}`} items={items()} />
      <Show when={props.confirming && confirmAnchor()}>
        {(at) => (
          <Menu
            label={`Confirm deleting ${props.session.title}`}
            anchor={at()}
            items={confirmItems()}
            onClose={() => props.onConfirm()}
          />
        )}
      </Show>
    </>
  )
}
