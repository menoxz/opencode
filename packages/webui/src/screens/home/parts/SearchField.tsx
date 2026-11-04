import { Icon } from "../../../ui/icons"

/**
 * `SearchField` — le champ de recherche des menus, avec sa loupe **dans** le champ.
 *
 * Avant : un `<input type="search">` nu, sans icône et avec 4 px de rembourrage. Rien ne disait qu'on
 * pouvait taper pour filtrer — la loupe était absente, et le champ se lisait comme une ligne de texte
 * ordinaire. Trois menus (workspace, agent, modèle) répétaient cette même absence (relevé le
 * 2026-11-04).
 *
 * Trois décisions :
 *  - **La loupe est dans le champ, à gauche du texte.** C'est la convention de tous les champs de
 *    recherche : l'icône à l'extérieur oblige à associer deux objets, et l'icône à droite passe pour un
 *    bouton d'action.
 *  - **Le rembourrage vient du conteneur, pas de l'input.** L'input n'a ni bordure ni fond : c'est le
 *    conteneur qui porte le cadre, donc l'icône et le texte partagent exactement le même retrait
 *    vertical, quelle que soit la taille de police.
 *  - **`aria-label` reste sur l'input**, et le libellé visible est le `placeholder` : un lecteur d'écran
 *    annonce « champ de recherche, Filtrez les agents », pas une icône muette.
 */
export function SearchField(props: {
  value: string
  onValue: (value: string) => void
  placeholder: string
  label: string
  onEscape?: () => void
}) {
  return (
    <label class="start-field">
      <Icon name="search" />
      <input
        class="start-search"
        type="search"
        placeholder={props.placeholder}
        aria-label={props.label}
        value={props.value}
        onInput={(event) => props.onValue(event.currentTarget.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") props.onEscape?.()
        }}
      />
    </label>
  )
}
