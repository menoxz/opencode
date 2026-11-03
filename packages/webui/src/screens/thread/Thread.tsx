import { For, Show, createMemo, createResource, createSignal } from "solid-js"
import { threadTurns } from "../../domain/thread"
import { listMessages, sendPrompt } from "../../transport/session"
import { Composer } from "./parts/Composer"
import { ThreadEmpty } from "./parts/ThreadEmpty"
import { ThreadHead } from "./parts/ThreadHead"
import { Turn } from "./parts/Turn"

/**
 * `Thread` — le fil d'une session : **assembleur**, aucun JSX de contenu (ADR-014 règle 5).
 *
 * Ce que l'écran possède : la lecture des messages, l'envoi, et l'état de l'envoi. Ce qu'il ne
 * possède pas : la route (elle vient de la coque), le titre (il vient du rail), la décision de ce qui
 * s'affiche (elle est dans `domain/thread.ts`).
 *
 * Deux détails qui font la différence entre « ça marche » et « c'est maniable » :
 *  - **le défilement suit le dernier message** après un envoi, sinon on répond sans voir sa réponse ;
 *  - **un échec d'envoi ne vide pas la saisie** (`Composer` ne l'efface qu'après un `true`), et le
 *    message d'erreur s'affiche **au-dessus** du champ, là où le regard est déjà.
 */
export function Thread(props: { sessionId: string; title?: string; onBack: () => void }) {
  const [messages, { refetch }] = createResource(() => props.sessionId, (id) => listMessages(id))
  const [failure, setFailure] = createSignal<string>()
  const turns = createMemo(() => threadTurns(messages() ?? []))
  let body: HTMLDivElement | undefined

  const scrollToEnd = () => queueMicrotask(() => body?.scrollTo({ top: body.scrollHeight }))

  const send = async (text: string): Promise<boolean> => {
    setFailure()
    try {
      await sendPrompt(props.sessionId, text)
      await refetch()
      scrollToEnd()
      return true
    } catch (cause) {
      setFailure(`Could not send — ${cause instanceof Error ? cause.message : String(cause)}`)
      return false
    }
  }

  const reload = () => {
    setFailure()
    // `refetch()` d'une ressource Solid rend la valeur **ou** une promesse selon l'état du cache :
    // on ne chaîne donc pas dessus, on défile après résolution du signal `turns`.
    void refetch()
    scrollToEnd()
  }

  const loadError = () => {
    const cause = messages.error as Error | undefined
    return cause?.message ?? String(messages.error ?? "")
  }

  return (
    <div class="thread">
      <ThreadHead title={props.title} onBack={() => props.onBack()} onRefresh={reload} />

      <div class="thread-body" ref={body}>
        <Show when={messages.loading}>
          <p class="thread-note">Loading messages…</p>
        </Show>

        <Show when={messages.error}>
          <p class="thread-error">Could not load this session — {loadError()}</p>
        </Show>

        <Show when={!messages.loading && !messages.error && turns().length === 0}>
          <ThreadEmpty />
        </Show>

        <For each={turns()}>{(turn) => <Turn turn={turn} />}</For>
      </div>

      <Show when={failure()}>
        <p class="thread-error">{failure()}</p>
      </Show>

      <Composer disabled={messages.loading} onSend={send} />
    </div>
  )
}
