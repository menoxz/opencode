import type { SessionEntry } from "../model"
import type { MenuItem } from "../../../ui/menu"
import { RowMenu } from "./RowMenu"

/**
 * `SessionMenu` — les commandes d'une session, derrière un seul bouton « … ».
 *
 * Elles étaient trois icônes posées sur la ligne, révélées au survol (état du 2026-11-03). Deux coûts
 * mesurés : le titre se resserrait de leur largeur au moment où on le visait, et la suppression en deux
 * temps affichait « Delete? » **dans** la ligne, poussant encore le texte. Le menu nomme chaque commande
 * en toutes lettres, titre de la session compris — « Delete Architecture frontend… » ne se confond pas
 * avec la ligne voisine.
 *
 * La suppression reste en **deux temps** : choisir « Delete » ne supprime rien, il rouvre le même menu
 * sur « Confirm deleting … » / « Cancel ». C'est le rôle de `autoOpen` — le deuxième temps ne demande
 * donc aucun clic de plus qu'avant, et il ne se déclenche jamais depuis un survol mal placé.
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
  const items = (): MenuItem[] => {
    const { session } = props

    if (props.confirming) {
      return [
        {
          icon: "trash",
          label: "Confirm delete",
          danger: true,
          onSelect: () => {
            props.onConfirm()
            props.onDelete(session.id)
          },
        },
        { icon: "back", label: "Cancel", onSelect: () => props.onConfirm() },
      ]
    }

    const list: MenuItem[] = []
    // Une session occupée refuse les deux écritures : deux écritures concurrentes sur la même session
    // n'ont pas de sens. Copier le lien reste offert — c'est une lecture.
    // Les libellés ne portent **pas** le titre de la session (2026-11-04) : le panneau s'ouvre à côté
    // d'elle, et répéter un titre de 60 caractères dans trois entrées rendait le menu plus large que la
    // colonne. Le nom de la session est déjà sur le `aria-label` du panneau, donc un lecteur d'écran
    // sait de quelle ligne il parle.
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
        onSelect: () => props.onConfirm(session.id),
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
    <RowMenu label={`Actions for ${props.session.title}`} items={items()} autoOpen={props.confirming} />
  )
}
