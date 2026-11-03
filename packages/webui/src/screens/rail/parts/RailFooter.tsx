import { Icon } from "../../../ui/icons"
import { Row } from "../../../ui/row"

/**
 * `RailFooter` — la zone D : l'accès à l'état du serveur, **ancré en bas**, hors du flux défilant
 * (ADR-015). C'est ce qui évite l'aller-retour « défiler jusqu'en bas, puis remonter ».
 *
 * Ce qui a été retiré le 2026-11-03, et pourquoi : deux lignes pour un compte (`local`) et pour des
 * réglages qui n'existaient pas. Il n'y a **aucune authentification** dans ce build — afficher
 * « local » comme un compte est une fiction, et une ligne qui n'ouvre rien est un mensonge. Les deux
 * sont remplacées par une seule entrée, qui montre du réel : version, santé, chemins, portée.
 */
export function RailFooter(props: { onServer: () => void; onSettings: () => void }) {
  return (
    <div class="rail-footer">
      <Row leading={<Icon name="settings" />} label="Settings" title="Archived folders, scope, server" onClick={props.onSettings} />
      <Row leading={<Icon name="sliders" />} label="Server" title="Server and session scope" onClick={props.onServer} />
    </div>
  )
}
