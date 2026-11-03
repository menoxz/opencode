import { Icon } from "../../../ui/icons"
import { Row } from "../../../ui/row"
import { initial } from "../model"

/**
 * `RailFooter` — la zone D : le compte et l'accès aux réglages, **ancrés en bas**, hors du flux
 * défilant (ADR-015). C'est ce qui évite l'aller-retour « défiler jusqu'en bas, puis remonter ».
 *
 * Décision 2-A appliquée : les outils (plugins, tâches) ne sont **pas** ici, ils sont en zone B.
 *
 * Le compte porte ses **initiales** dans une pastille ronde plutôt qu'une icône : une icône générique
 * ne dit pas qui est connecté, deux lettres le disent. C'est aussi ce que fait la référence.
 */
export function RailFooter(props: { account: string; onSettings: () => void; onAccount?: () => void }) {
  return (
    <div class="rail-footer">
      <Row
        leading={<span class="rail-avatar">{initial(props.account)}</span>}
        label={props.account}
        title={props.account}
        onClick={props.onAccount}
      />
      <Row leading={<Icon name="sliders" />} label="Settings" onClick={props.onSettings} />
    </div>
  )
}
