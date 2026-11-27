import { For } from "solid-js"
import type { MessageRow as Row } from "../../../domain/groups"
import { MessageRow } from "./MessageRow"

/**
 * `GroupLog` — le journal d'un groupe, et **le seul agrégat** de l'écran.
 *
 * `role="log"` + `aria-live="polite"` : c'est le motif prescrit par WAI-ARIA pour un flux qui
 * s'ajoute en cours de lecture — ordre significatif, annonce sans voler le focus. `aria-atomic`
 * reste faux : un message annoncé ne doit pas faire relire les vingt précédents.
 */
export function GroupLog(props: { rows: readonly Row[]; title: string }) {
  return (
    <section class="group-log" aria-label={props.title}>
      <div class="group-log-body" role="log" aria-live="polite" aria-relevant="additions" aria-atomic="false">
        <For each={props.rows} fallback={<p class="group-log-empty">No messages yet.</p>}>
          {(row) => <MessageRow row={row} />}
        </For>
      </div>
    </section>
  )
}
