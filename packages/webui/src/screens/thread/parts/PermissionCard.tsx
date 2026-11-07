import { For, Show, createSignal } from "solid-js"
import type { PermissionRequest } from "../../../domain/stream"
import { Icon } from "../../../ui/icons"
import { streamCopy } from "../model"
import { permissionIcon, permissionLabel, permissionScope } from "../permission-identity"

/**
 * `PermissionCard` — une demande d'autorisation, dans le fil.
 *
 * Les trois réponses du serveur sont les seules (`permission/index.ts:57` : `once | always | reject`),
 * et elles sont affichées **dans cet ordre** : le geste le plus fréquent d'abord, le plus large
 * ensuite, le refus en dernier et sans couleur d'accent — refuser n'est pas une faute (ADR-013).
 *
 * **Le domaine donne son identité à la carte** (`permission-identity.ts`) : une icône de famille et une
 * question en clair. Auparavant la carte affichait `request.permission`, c'est-à-dire `bash` ou `edit` —
 * le nom technique tenait lieu de question, et l'utilisateur devait le traduire pour décider. Une
 * demande sans sa portée ne se décide pas : « autoriser » sans savoir quoi autoriser est un clic à
 * l'aveugle, et c'est exactement ce qui rend les permissions dangereuses.
 *
 * Le nom technique n'est pas perdu : il reste dans `data-permission`, pour le diagnostic.
 */
export function PermissionCard(props: {
  request: PermissionRequest
  onReply: (id: string, reply: "once" | "always" | "reject") => void
}) {
  const copy = streamCopy()
  const [sending, setSending] = createSignal<"once" | "always" | "reject">()

  const answer = (reply: "once" | "always" | "reject") => {
    if (sending()) return
    setSending(reply)
    props.onReply(props.request.id, reply)
  }

  return (
    <section
      class="control control-permission"
      aria-label={copy.permissionTitle}
      data-permission={props.request.permission}
    >
      <header class="control-head">
        <Icon name={permissionIcon(props.request.permission)} size={16} />
        <span class="control-kind">{copy.permissionTitle}</span>
        <span class="control-scope">
          {permissionScope(props.request.permission, props.request.patterns.length)}
        </span>
      </header>

      <p class="control-question-text">{permissionLabel(props.request.permission)}</p>

      <Show when={props.request.patterns.length > 0}>
        <ul class="control-patterns">
          <For each={props.request.patterns.slice(0, 6)}>{(pattern) => <li class="control-pattern">{pattern}</li>}</For>
        </ul>
      </Show>

      <div class="control-actions">
        <button
          class="control-reply"
          type="button"
          disabled={sending() !== undefined}
          onClick={() => answer("once")}
        >
          {copy.permissionOnce}
        </button>
        <button
          class="control-reply"
          type="button"
          disabled={sending() !== undefined}
          onClick={() => answer("always")}
        >
          {copy.permissionAlways}
        </button>
        <button
          class="control-reply is-quiet"
          type="button"
          disabled={sending() !== undefined}
          onClick={() => answer("reject")}
        >
          {copy.permissionReject}
        </button>
      </div>
    </section>
  )
}
