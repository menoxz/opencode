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
 *
 * **« Settings » a suivi le même chemin le 2026-11-03.** La feuille ne contenait que la liste des
 * dossiers archivés ; maintenant que ces dossiers restent dans le rail et s'y restaurent, elle ne
 * contenait plus rien. Une entrée de réglages vide est la fiction que ce pied de rail combat : elle
 * sort, et « Server » reste seule parce qu'elle, elle montre quelque chose.
 */
export function RailFooter(props: { onServer: () => void }) {
  return (
    <div class="rail-footer">
      <Row leading={<Icon name="sliders" />} label="Server" title="Server and session scope" onClick={props.onServer} />
    </div>
  )
}
