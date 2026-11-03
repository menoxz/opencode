import { Button } from "../../../ui/button"
import { Icon } from "../../../ui/icons"

/**
 * L'archive vide. Elle dit **comment** on arrive ici : un état vide sans geste ni explication renvoie
 * l'utilisateur au rail sans lui apprendre que le « … » d'un dossier archive.
 */
export function ArchiveEmpty(props: { onBack: () => void }) {
  return (
    <div class="archived-empty">
      <p class="archived-empty-title">Nothing is archived.</p>
      <p class="archived-empty-note">
        Archiving hides a folder from the sidebar without touching the server. Use the “…” button on a folder to hide
        it — it comes back here.
      </p>
      <Button variant="quiet" icon={<Icon name="back" size={16} />} onClick={() => props.onBack()}>
        Back to sessions
      </Button>
    </div>
  )
}
