import { For, Show } from "solid-js"
import type { QuestionInfo } from "../../../domain/stream"
import type { QuestionAnswers } from "../../../domain/question"

/**
 * La revue : ce qui partira, question par question.
 *
 * Une question sans réponse est **nommée** plutôt que comptée : un envoi grisé sans explication laissait
 * deviner ce qui manquait.
 */
export function QuestionReview(props: {
  questions: readonly QuestionInfo[]
  state: QuestionAnswers
  missingLabel: string
}) {
  return (
    <ul class="question-review">
      <For each={props.questions}>
        {(info, index) => {
          const value = () => (props.state.answers[index()] ?? []).join(", ")
          return (
            <li class="question-review-item">
              <span class="question-review-head">{info.header ?? `Question ${index() + 1}`}</span>
              <Show
                when={value().length > 0}
                fallback={<span class="question-review-missing">{props.missingLabel}</span>}
              >
                <span>{value()}</span>
              </Show>
            </li>
          )
        }}
      </For>
    </ul>
  )
}
