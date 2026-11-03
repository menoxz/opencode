import { Row } from "../../../ui/row"

/**
 * `ToolRow` — une surface qu'on ouvre (plugins, tâches automatisées), en zone B (décision 2-A).
 *
 * Pas d'icône : le jeu d'icônes du dépôt a été supprimé avec le reste le 2026-11-03, et en inventer
 * un ici produirait des glyphes qui ne correspondraient à rien. Le libellé seul tient à 280 px.
 */
export function ToolRow(props: { label: string; onClick?: () => void }) {
  return <Row label={props.label} depth={0} onClick={props.onClick} />
}
