import { Row } from "../../../ui/row"

/**
 * `RailFooter` — la zone D : le compte et l'accès aux réglages, **ancrés en bas**, hors du flux
 * défilant (ADR-015). C'est ce qui évite l'aller-retour « défiler jusqu'en bas, puis remonter ».
 *
 * Décision 2-A appliquée : les outils (plugins, tâches) ne sont **pas** ici, ils sont en zone B.
 */
export function RailFooter(props: { account: string; onSettings: () => void; onAccount?: () => void }) {
  return (
    <div class="rail-footer">
      <Row label={props.account} depth={0} onClick={props.onAccount} title={props.account} />
      <Row label="settings" depth={0} onClick={props.onSettings} />
    </div>
  )
}
