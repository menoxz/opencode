import { Show } from "solid-js"
import type { AuditRow as AuditRowModel } from "../model"
import { auditTime } from "../model"

/** Les identifiants de la ligne, dans l'ordre du plus précis au plus large (`AC-10`). */
function identifiers(row: AuditRowModel): string[] {
  return [row.callID, row.partID, row.messageID].filter(
    (value): value is string => typeof value === "string" && value.length > 0,
  )
}

/**
 * Copie les identifiants de la ligne.
 *
 * Un contexte non sécurisé n'expose pas `navigator.clipboard` : on ne fait alors **rien**, sans
 * message — l'utilisateur n'a aucune action à prendre sur un presse-papiers absent, et une alerte
 * serait plus gênante que l'absence de copie. Un refus de l'API est avalé pour la même raison ; le
 * bouton ne prétend jamais avoir copié, il ne l'annonce pas non plus.
 */
function copyIdentifiers(row: AuditRowModel): void {
  const value = identifiers(row).join(" · ")
  if (value.length === 0) return
  const board = typeof navigator === "undefined" ? undefined : navigator.clipboard
  if (!board) return
  void board.writeText(value).catch(() => undefined)
}

/**
 * `AuditRow` — une ligne de la piste d'audit, **fermée par défaut** (D-0025).
 *
 * Ce que la rangée fermée dit : ce qui a été fait, son état et sa durée, et l'heure. Ce qu'elle garde
 * plié : les identifiants et la demande/sortie de l'outil. Une piste d'audit se parcourt d'abord, se
 * détaille ensuite — un dump ouvert partout ne se lit pas.
 *
 * Les trois `data-*` sont là pour l'inspection et pour la recopie (`Copy`), jamais pour la lecture :
 * le libellé parle, les identifiants rattachent. Un identifiant absent ne produit aucun attribut —
 * `data-part=""` ferait croire à un registre qui n'existe pas.
 */
export function AuditRow(props: { row: AuditRowModel }) {
  const time = () => auditTime(props.row.at)

  return (
    <details
      class="logs-row"
      data-kind={props.row.kind}
      data-call={props.row.callID}
      data-part={props.row.partID}
      data-message={props.row.messageID}
    >
      <summary class="logs-row-head">
        <span class="logs-row-label">{props.row.label}</span>
        <span class="logs-row-detail">{props.row.detail}</span>
        <time
          class="logs-row-time"
          datetime={props.row.at > 0 ? new Date(props.row.at).toISOString() : undefined}
        >
          {time()}
        </time>
      </summary>
      <div class="logs-row-ids">
        <code class="logs-row-code">{identifiers(props.row).join(" · ")}</code>
        <button type="button" class="logs-row-copy" onClick={() => copyIdentifiers(props.row)}>
          Copy
        </button>
      </div>
      <Show when={props.row.payload}>
        {(payload) => <pre class="logs-payload">{payload()}</pre>}
      </Show>
    </details>
  )
}
