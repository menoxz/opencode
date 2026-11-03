import { Icon, type IconName } from "../../../ui/icons"
import { Row } from "../../../ui/row"

/**
 * `ToolRow` — une surface qu'on ouvre (plugins, tâches automatisées, le reste), en zone B.
 *
 * L'icône vient de `ui/icons` : la référence marque chaque ligne par un pictogramme, et une colonne
 * de navigation qui n'affiche que des mots se lit comme une liste de texte sans hiérarchie. Le nom de
 * l'icône est passé par l'appelant, pas choisi ici : la partie affiche, elle ne décide pas.
 */
export function ToolRow(props: { label: string; icon: IconName; onClick?: () => void }) {
  return <Row leading={<Icon name={props.icon} />} label={props.label} onClick={props.onClick} />
}
