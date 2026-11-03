import { Icon } from "../../../ui/icons"
import { Row } from "../../../ui/row"

/**
 * `RailFooter` — la zone D : le compte et l'accès aux réglages, **ancrés en bas**, hors du flux
 * défilant (ADR-015). C'est ce qui évite l'aller-retour « défiler jusqu'en bas, puis remonter ».
 *
 * Décision 2-A appliquée : les outils (plugins, tâches) ne sont **pas** ici, ils sont en zone B.
 *
 * Les deux lignes portent une icône comme celles de la référence, mais leur sens est le nôtre :
 * l'étoile marque le compte local, les réglettes l'accès aux réglages.
 */
export function RailFooter(props: { account: string; onSettings: () => void; onAccount?: () => void }) {
  return (
    <div class="rail-footer">
      <Row leading={<Icon name="sparkle" />} label={props.account} title={props.account} onClick={props.onAccount} />
      <Row leading={<Icon name="sliders" />} label="settings" onClick={props.onSettings} />
    </div>
  )
}
