import { Show } from "solid-js"

/**
 * La ligne « réponse libre » et son champ.
 *
 * Extraite de `QuestionCard.tsx` le 2026-11-11 (plafond de 250 lignes, et une part par fichier). Elle ne
 * décide rien : elle remonte l'ouverture du champ, la saisie, la validation et l'annulation.
 */
export function QuestionCustom(props: {
  index: number
  label: string
  value: string
  editing: boolean
  picked: boolean
  selected: boolean
  onOpen: () => void
  onInput: (value: string) => void
  onCommit: () => void
  onCancel: () => void
}) {
  return (
    <div class="question-custom">
      <button
        class="control-option question-option"
        classList={{ "is-picked": props.picked, "is-selected": props.selected }}
        type="button"
        onClick={props.onOpen}
      >
        <span class="question-number">{props.index + 1}</span>
        <span class="question-label">{props.label}</span>
      </button>
      <Show when={props.editing}>
        <input
          class="question-input"
          type="text"
          value={props.value}
          placeholder={props.label}
          aria-label={props.label}
          onInput={(event) => props.onInput(event.currentTarget.value)}
          onKeyDown={(event) => {
            // La carte écoute aussi le clavier : sans cette barrière, Échap fermerait deux fois.
            event.stopPropagation()
            if (event.key === "Enter") {
              event.preventDefault()
              props.onCommit()
              return
            }
            if (event.key === "Escape") {
              event.preventDefault()
              props.onCancel()
            }
          }}
        />
      </Show>
    </div>
  )
}
