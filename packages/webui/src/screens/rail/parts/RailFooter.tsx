import { Icon } from "../../../ui/icons"
import { Row } from "../../../ui/row"

/**
 * `RailFooter` — la zone D : les destinations permanentes, **ancrées en bas**, hors du flux défilant
 * (ADR-015). C'est ce qui évite l'aller-retour « défiler jusqu'en bas, puis remonter ».
 *
 * Ce qui a été retiré le 2026-11-03, et pourquoi : deux lignes pour un compte (`local`) et pour des
 * réglages qui n'existaient pas. Il n'y a **aucune authentification** dans ce build — afficher
 * « local » comme un compte est une fiction, et une ligne qui n'ouvre rien est un mensonge. Les deux
 * sont remplacées par une entrée, qui montre du réel : version, santé, chemins, portée.
 *
 * **« Archived » est le retour arrière de l'archivage.** Les dossiers archivés ne sont pas dans la
 * liste : c'est le principe même d'une archive. Il faut donc une porte, une seule, permanente et
 * visible depuis n'importe où dans le rail — sinon l'archivage est une suppression qu'on ne peut plus
 * défaire. La ligne a l'icône de l'archive pour se distinguer du réglage serveur voisin.
 */
export function RailFooter(props: { onArchived: () => void; onServer: () => void }) {
  return (
    <div class="rail-footer">
      <Row leading={<Icon name="archive" />} label="Archived" tip={<span>Folders you have set aside</span>} onClick={props.onArchived} />
      <Row leading={<Icon name="sliders" />} label="Server" tip={<span>Server and session scope</span>} onClick={props.onServer} />
    </div>
  )
}
