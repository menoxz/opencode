import { For } from "solid-js"
import type { QuestionInfo } from "../../../domain/stream"
import type { QuestionAnswers } from "../../../domain/question"

/**
 * La barre d'onglets d'une question à plusieurs volets : une question par onglet, plus la revue.
 *
 * Elle ne décide rien : elle rend l'état reçu et remonte le choix. Une question déjà répondue porte une
 * coche, sans quoi il fallait ouvrir la revue pour savoir où on en était.
 */
export function QuestionTabs(props: {
  questions: readonly QuestionInfo[]
  state: QuestionAnswers
  confirming: boolean
  reviewLabel: string
  onSelect: (tab: number) => void
}) {
  return (
    <div class="question-tabs" role="tablist">
      <For each={props.questions}>
        {(info, index) => (
          <button
            class="question-tab"
            classList={{
              "is-active": !props.confirming && props.state.tab === index(),
              "is-answered": (props.state.answers[index()] ?? []).length > 0,
            }}
            type="button"
            role="tab"
            aria-selected={!props.confirming && props.state.tab === index() ? "true" : "false"}
            onClick={() => props.onSelect(index())}
          >
            {info.header ?? `Question ${index() + 1}`}
          </button>
        )}
      </For>
      <button
        class="question-tab"
        classList={{ "is-active": props.confirming }}
        type="button"
        role="tab"
        aria-selected={props.confirming ? "true" : "false"}
        onClick={() => props.onSelect(props.questions.length)}
      >
        {props.reviewLabel}
      </button>
    </div>
  )
}
