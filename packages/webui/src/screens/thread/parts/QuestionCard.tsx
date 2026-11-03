import { For, Show, createSignal } from "solid-js"
import { Button } from "../../../ui/button"
import type { QuestionRequest } from "../../../domain/stream"
import { streamCopy } from "../model"

/**
 * `QuestionCard` — la question de l'agent, **dans le fil**.
 *
 * Trois décisions :
 *  - **les réponses sont indexées dans l'ordre des questions** (`answers: string[][]`) : c'est la
 *    forme du serveur (`question/index.ts:68-76`), pas un tableau plat inventé ici ;
 *  - **l'état local survit aux re-rendus du flux** : un `part.delta` qui arrive pendant qu'on coche ne
 *    doit pas décocher — l'état des choix vit dans la carte, pas dans le message ;
 *  - **« Dismiss » n'est pas une réponse** : il rejette la question (`/reject`), ce qui débloque
 *    l'agent sans lui faire croire qu'on a répondu. Un bouton qui enverrait une réponse vide serait
 *    un mensonge.
 */
export function QuestionCard(props: {
  request: QuestionRequest
  onReply: (id: string, answers: string[][]) => void
  onReject: (id: string) => void
}) {
  const copy = streamCopy()
  const [picked, setPicked] = createSignal<string[][]>(props.request.questions.map(() => []))
  const [sending, setSending] = createSignal(false)

  const toggle = (index: number, label: string, multiple: boolean) => {
    setPicked((current) =>
      current.map((answers, position) => {
        if (position !== index) return answers
        if (multiple) return answers.includes(label) ? answers.filter((entry) => entry !== label) : [...answers, label]
        return [label]
      }),
    )
  }

  const ready = () => picked().every((answers) => answers.length > 0)

  const submit = () => {
    if (!ready() || sending()) return
    setSending(true)
    props.onReply(props.request.id, picked())
  }

  return (
    <section class="control control-question" aria-label={copy.questionTitle}>
      <header class="control-head">
        <span class="control-kind">{copy.questionTitle}</span>
        <button class="control-dismiss" type="button" onClick={() => props.onReject(props.request.id)}>
          {copy.questionSkip}
        </button>
      </header>

      <For each={props.request.questions}>
        {(info, index) => (
          <div class="control-question-item">
            <Show when={info.header}>
              <p class="control-question-head">{info.header}</p>
            </Show>
            <p class="control-question-text">{info.question}</p>
            <Show when={info.multiple}>
              <p class="control-note">{copy.questionMultiple}</p>
            </Show>

            <div class="control-options">
              <For each={info.options}>
                {(option) => {
                  const active = () => picked()[index()]?.includes(option.label) ?? false
                  return (
                    <button
                      class="control-option"
                      classList={{ "is-picked": active() }}
                      type="button"
                      aria-pressed={active() ? "true" : "false"}
                      onClick={() => toggle(index(), option.label, info.multiple)}
                    >
                      <span class="control-option-label">{option.label}</span>
                      <Show when={option.description}>
                        <span class="control-option-note">{option.description}</span>
                      </Show>
                    </button>
                  )
                }}
              </For>
            </div>
          </div>
        )}
      </For>

      <div class="control-actions">
        <Button disabled={!ready() || sending()} onClick={() => submit()}>
          {sending() ? copy.questionSend : copy.questionSend}
        </Button>
      </div>
    </section>
  )
}
