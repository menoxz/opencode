import { For, Show, createMemo, createSignal, onMount } from "solid-js"
import type { QuestionInfo, QuestionRequest } from "../../../domain/stream"
import {
  answerState,
  answersFor,
  answeredCount,
  isConfirmTab,
  isSingle,
  keyAction,
  moveRow,
  moveTab,
  offersCustom,
  onCustomRow,
  pick,
  setEditing,
  toggle,
  type QuestionAnswers,
} from "../../../domain/question"
import { Button } from "../../../ui/button"
import { streamCopy } from "../model"
import { QuestionCustom } from "./QuestionCustom"
import { QuestionReview } from "./QuestionReview"
import { QuestionTabs } from "./QuestionTabs"

/**
 * `QuestionCard` — la question de l'agent, **dans son fil**, au comportement du TUI.
 *
 * Ce qui change par rapport à la carte précédente, et pourquoi :
 *  - **choix unique = réponse immédiate** : cliquer une option répond et ferme la carte. Avant, il
 *    fallait cliquer l'option *puis* trouver un bouton d'envoi — deux gestes pour une décision unique ;
 *  - **onglets** dès qu'il y a plusieurs questions, avec une revue de ce qui partira ;
 *  - **réponse libre** (« Type your own answer ») quand l'agent l'autorise ;
 *  - **clavier complet** : la table des touches vit dans `domain/question.ts` (`keyAction`), testée sans
 *    DOM. Une carte qui ne se pilote qu'à la souris bloque ceux qui tapent.
 *
 * Les onglets, la revue et la saisie libre sont des composants séparés (`QuestionTabs`,
 * `QuestionReview`, `QuestionCustom`) : ce fichier ne garde que l'état et les gestes.
 */
export function QuestionCard(props: {
  request: QuestionRequest
  onReply: (id: string, answers: string[][]) => void
  onReject: (id: string) => void
}) {
  const copy = streamCopy()
  const questions = createMemo(() => props.request.questions)
  const single = createMemo(() => isSingle(questions()))
  const [state, setState] = createSignal<QuestionAnswers>(answerState(props.request.questions))
  const [sent, setSent] = createSignal(false)

  const confirming = () => isConfirmTab(questions(), state())
  const tab = () => (confirming() ? questions().length - 1 : state().tab)
  const question = (): QuestionInfo | undefined => questions()[tab()]
  const multi = () => question()?.multiple === true
  const options = () => question()?.options ?? []
  const input = () => state().custom[tab()] ?? ""
  const picked = (label: string) => (state().answers[tab()] ?? []).includes(label)
  const customPicked = () => input().length > 0 && picked(input())
  const ready = () => answersFor(questions(), state()) !== undefined

  const reply = (answers: string[][]) => {
    if (sent()) return
    setSent(true)
    props.onReply(props.request.id, answers)
  }

  /** Choisit une réponse et, si la question n'en attend qu'une, envoie aussitôt. */
  const choose = (label: string) => {
    if (multi()) {
      setState(toggle(state(), tab(), label))
      return
    }
    const next = pick(state(), tab(), [label])
    if (single()) {
      reply([[label]])
      return
    }
    setState(moveTab(questions(), next, 1))
  }

  /** La saisie libre ne compte qu'une fois validée : Entrée, ou la validation explicite. */
  const commitCustom = () => {
    const value = input().trim()
    if (value.length === 0) {
      setState(setEditing(state(), false))
      return
    }
    const answers = multi() ? [...(state().answers[tab()] ?? []), value] : [value]
    setState(setEditing(pick(state(), tab(), answers, value), false))
    if (single()) reply([[value]])
  }

  const submit = () => {
    const answers = answersFor(questions(), state())
    if (answers) reply(answers)
  }

  const editCustom = (value: string) => {
    const inputs = [...state().custom]
    inputs[tab()] = value
    setState({ ...state(), custom: inputs })
  }

  const onKeyDown = (event: KeyboardEvent) => {
    if (state().editing && event.key !== "Escape") return
    const action = keyAction(event.key, event.shiftKey, {
      confirming: confirming(),
      options: options(),
      onCustomRow: onCustomRow(question(), state()),
      customAllowed: offersCustom(question()),
    })
    if (action.kind === "none") return
    event.preventDefault()
    if (action.kind === "reject") {
      props.onReject(props.request.id)
      return
    }
    if (action.kind === "submit") {
      submit()
      return
    }
    if (action.kind === "choose") {
      choose(action.label)
      return
    }
    if (action.kind === "edit") {
      setState(setEditing(state(), true))
      return
    }
    if (action.kind === "move-row") {
      setState(moveRow(question(), state(), action.delta))
      return
    }
    if (action.kind === "move-tab") {
      setState(moveTab(questions(), state(), action.delta))
      return
    }
    setState({ ...state(), selected: action.index })
  }

  onMount(() => {
    // Le clavier doit fonctionner sans clic préalable : la carte prend le focus à son apparition.
    document.querySelector<HTMLElement>(`[data-question="${props.request.id}"]`)?.focus()
  })

  return (
    <section
      class="control control-question"
      data-question={props.request.id}
      tabindex="0"
      aria-label={copy.questionTitle}
      onKeyDown={onKeyDown}
    >
      <header class="control-head">
        <span class="control-kind">{copy.questionTitle}</span>
        <button class="control-dismiss" type="button" onClick={() => props.onReject(props.request.id)}>
          {copy.questionSkip}
        </button>
      </header>

      <Show when={!single()}>
        <QuestionTabs
          questions={questions()}
          state={state()}
          confirming={confirming()}
          reviewLabel={copy.questionReview}
          onSelect={(index) => setState({ ...state(), tab: index, selected: 0 })}
        />
      </Show>

      <Show
        when={!confirming()}
        fallback={<QuestionReview questions={questions()} state={state()} missingLabel={copy.questionUnanswered} />}
      >
        <p class="control-question-text">
          {question()?.question}
          <Show when={multi()}>
            <span class="control-note"> · {copy.questionMultiple}</span>
          </Show>
        </p>

        <div class="control-options">
          <For each={options()}>
            {(option, index) => (
              <button
                class="control-option question-option"
                classList={{
                  "is-picked": picked(option.label),
                  "is-selected": state().selected === index(),
                }}
                type="button"
                aria-pressed={picked(option.label) ? "true" : "false"}
                onClick={() => choose(option.label)}
              >
                <span class="question-number">{index() + 1}</span>
                <span class="question-label">{option.label}</span>
                <Show when={option.description}>
                  <span class="question-note">{option.description}</span>
                </Show>
              </button>
            )}
          </For>

          <Show when={offersCustom(question())}>
            <QuestionCustom
              index={options().length}
              label={copy.questionCustom}
              value={input()}
              editing={state().editing}
              picked={customPicked()}
              selected={onCustomRow(question(), state())}
              onOpen={() => setState(setEditing(state(), true))}
              onInput={editCustom}
              onCommit={commitCustom}
              onCancel={() => setState(setEditing(state(), false))}
            />
          </Show>
        </div>
      </Show>

      <div class="control-actions">
        <span class="question-progress">
          {answeredCount(state())}/{questions().length}
        </span>
        <Show when={!single() && !confirming()}>
          <Button onClick={() => setState(moveTab(questions(), state(), 1))}>{copy.questionNext}</Button>
        </Show>
        <Show when={!single() && (confirming() || multi())}>
          <Button disabled={!ready() || sent()} onClick={submit}>
            {copy.questionSend}
          </Button>
        </Show>
      </div>
    </section>
  )
}
