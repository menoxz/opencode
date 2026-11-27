import { Show } from "solid-js"
import { messageLabel, type MessageRow as Row } from "../../../domain/groups"

/** Heure locale courte : l'horodatage ISO reste dans `datetime`, jamais affiché. */
const clock = (at: number) => new Date(at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })

/**
 * `MessageRow` — un message du journal, en une ligne nommée.
 *
 * Le nom accessible est « agent + acte + heure » : un lecteur d'écran annonce *qui* a dit *quoi*, et
 * le corps reste une description. Rien ici ne dépend de la couleur : `needs answer` est un mot,
 * l'erreur un mot, la couleur ne fait que renforcer.
 */
export function MessageRow(props: { row: Row }) {
  const titleID = () => `acm-${props.row.id}`
  return (
    <article
      class="group-message"
      classList={{ "is-attention": props.row.attention, "is-failed": props.row.state === "failed" }}
      aria-labelledby={titleID()}
    >
      <p class="group-message-head" id={titleID()}>
        <span class="group-message-agent">{props.row.agent}</span>
        <span class="group-message-verb">{messageLabel(props.row)}</span>
        <time class="group-message-time" datetime={new Date(props.row.at).toISOString()}>
          {clock(props.row.at)}
        </time>
        <Show when={props.row.attention}>
          <span class="group-message-flag">needs answer</span>
        </Show>
      </p>
      <p class="group-message-text">{props.row.text}</p>
    </article>
  )
}
