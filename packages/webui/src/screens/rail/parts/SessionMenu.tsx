import type { SessionEntry } from "../model"
import { MENU_GAP, Menu, type MenuItem } from "../../../ui/menu"
import { RowMenu } from "./RowMenu"

/**
 * `SessionMenu` — les commandes d'une session, derrière un seul bouton « … ».
 *
 * **La confirmation est un menu à part, ancré sur le bouton de la ligne** (correctif du 2026-11-09).
 * L'ancienne version rouvrait le **même** `RowMenu` via `autoOpen`, et `Menu` exécute `close()` après
 * `onSelect()` : l'ancre était remise à zéro et le panneau retombait au coin de la fenêtre.
 *
 * **L'ancre vit dans le parent** (`ProjectBlock`), pas ici. Deux tentatives l'avaient posée en local et
 * les deux ont échoué de la même façon : le composant est remonté entre le clic et le rendu, donc le
 * signal local repartait à vide — mesuré sur la page, plus aucun panneau ne s'ouvrait (`menusOpen: 0`).
 * `confirmingId` du parent, lui, survit (le doute n'est pas permis : la confirmation en deux temps
 * fonctionnait avec lui). L'état qui pilote l'affichage et celui qui porte l'ancre doivent donc vivre
 * au même endroit.
 *
 * L'ancre est le **bouton « … »** : c'est lui qui est sur la ligne (bord droit à 254 px), alors qu'un
 * item de menu est déjà décalé hors du rail.
 */
export function SessionMenu(props: {
  session: SessionEntry
  /** Le deuxième temps est armé pour cette session : `Delete` a été choisi, rien n'est encore détruit. */
  confirming: boolean
  /** Ancre de la confirmation, posée par le parent au moment du clic (survit au remontage). */
  anchor?: { top: number; left: number }
  /** Arme (`id` + ancre) ou désarme (`undefined`). */
  onConfirm: (id?: string, anchor?: { top: number; left: number }) => void
  onRename: (id: string) => void
  onDelete: (id: string) => void
  onCopy: (value: string, label: string) => void
}) {
  /** Le bouton « … » de la ligne : c'est lui qui porte la position à laquelle se raccrocher. */
  let trigger: HTMLButtonElement | undefined

  const confirmItems = (): MenuItem[] => [
    {
      icon: "trash",
      label: "Confirm delete",
      danger: true,
      onSelect: () => {
        /**
         * Agir avant de démonter : `onConfirm()` referme le panneau qui porte cette commande.
         *
         * **Insuffisant à lui seul** — mesuré le 2026-11-09 : après cette inversion, la session reste sur
         * le serveur (`GET /session/<id>` → 200) et l'action de suppression n'est jamais atteinte (aucun
         * log en console, alors que `DELETE /session/{id}` répond 200 en direct). Le défaut est donc en
         * amont de cette entrée de menu, pas dans son ordre.
         */
        props.onDelete(props.session.id)
        props.onConfirm()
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
        onSelect: () => {
          // Le rectangle du bouton, mesuré **pendant** le clic — le seul moment où il est sûr.
          const rect = trigger?.getBoundingClientRect()
          const anchor = rect ? { top: rect.top, left: rect.right + MENU_GAP } : undefined
          props.onConfirm(session.id, anchor)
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
      <RowMenu
        label={`Actions for ${props.session.title}`}
        items={items()}
        onTrigger={(element) => (trigger = element)}
      />
      {props.confirming && props.anchor ? (
        <Menu
          label={`Confirm deleting ${props.session.title}`}
          anchor={props.anchor}
          items={confirmItems()}
          onClose={() => props.onConfirm()}
        />
      ) : null}
    </>
  )
}
