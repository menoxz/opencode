import { createSignal } from "solid-js"

/**
 * `RenameField` — le renommage en place d'une session.
 *
 * Il remplace la ligne pendant l'édition, à la même hauteur : une boîte de dialogue pour un titre
 * serait disproportionnée, et un champ qui pousse la liste fait perdre la ligne des yeux.
 *
 * Trois règles, chacune pour un défaut évité :
 *  - **Entrée valide, Échap annule** : sans annulation, un renommage commencé par erreur ne se
 *    rattrape qu'en renommant à nouveau ;
 *  - **un titre vide est refusé** : `PATCH` l'accepterait, et la ligne deviendrait muette — donc
 *    impossible à retrouver pour la renommer encore ;
 *  - **le texte d'origine est sélectionné** : renommer remplace souvent tout le titre, et se placer
 *    au milieu du texte oblige à tout effacer à la main.
 */
export function RenameField(props: {
  value: string
  busy?: boolean
  onCommit: (value: string) => void
  onCancel: () => void
}) {
  const [draft, setDraft] = createSignal(props.value)

  const commit = () => {
    const clean = draft().trim()
    if (!clean || clean === props.value.trim()) {
      props.onCancel()
      return
    }
    props.onCommit(clean)
  }

  return (
    <input
      ref={(element) => {
        queueMicrotask(() => {
          element.focus()
          element.select()
        })
      }}
      class="rail-rename"
      type="text"
      aria-label={`Rename “${props.value}”`}
      value={draft()}
      disabled={props.busy}
      onInput={(event) => setDraft(event.currentTarget.value)}
      onClick={(event) => event.stopPropagation()}
      onBlur={() => commit()}
      onKeyDown={(event) => {
        event.stopPropagation()
        if (event.key === "Enter") {
          event.preventDefault()
          commit()
        }
        if (event.key === "Escape") {
          event.preventDefault()
          props.onCancel()
        }
      }}
    />
  )
}
