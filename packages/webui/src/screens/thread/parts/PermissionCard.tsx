import { For, Show, createSignal } from "solid-js"
import type { PermissionRequest } from "../../../domain/stream"
import { streamCopy } from "../model"

/**
 * `PermissionCard` — une demande d'autorisation, dans le fil.
 *
 * Les trois réponses du serveur sont les seules (`permission/index.ts:57` : `once | always | reject`),
 * et elles sont affichées **dans cet ordre** : le geste le plus fréquent d'abord, le plus large
 * ensuite, le refus en dernier et sans couleur d'accent — refuser n'est pas une faute (ADR-013).
 *
 * Ce que la carte montre : **ce qui** est demandé (`permission`) et **sur quoi** (`patterns`). Une
 * demande sans sa portée ne se décide pas ; « autoriser » sans savoir quoi autoriser est un clic à
 * l'aveugle, et c'est exactement ce qui rend les permissions dangereuses.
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
    <section class="control control-permission" aria-label={copy.permissionTitle}>
      <header class="control-head">
        <span class="control-kind">{copy.permissionTitle}</span>
        <span class="control-scope">{copy.permissionPatterns(props.request.patterns.length)}</span>
      </header>

      <p class="control-question-text">{props.request.permission}</p>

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
