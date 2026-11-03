import { Icon } from "../../../ui/icons"
import { Row } from "../../../ui/row"

/**
 * `RailEmpty` — l'état « rien à montrer » de la zone de navigation.
 *
 * Il remplace un lien souligné dans une phrase grise. Une phrase qui contient un lien se **lit** ; un
 * état vide doit se **traverser** : une ligne d'explication sourde, puis l'action possible, écrite
 * comme une ligne de navigation pour que le geste soit le même que partout ailleurs dans le rail.
 *
 * Deux causes distinctes, deux textes : aucune source (il faut ouvrir un dossier) et aucun résultat
 * (il faut vider le filtre). Les confondre laisserait l'utilisateur chercher un dossier qui existe
 * déjà.
 */
export function RailEmpty(props: { filtering: boolean; query: string; onOpenFolder?: () => void; onClear: () => void }) {
  return (
    <div class="rail-state">
      <p class="rail-state-text">
        {props.filtering ? `Nothing matches “${props.query.trim()}”.` : "No workspace yet."}
      </p>
      {props.filtering ? (
        <Row leading={<Icon name="search" />} label="Clear filter" onClick={props.onClear} />
      ) : (
        <Row leading={<Icon name="folder-plus" />} label="Open a folder" onClick={() => props.onOpenFolder?.()} />
      )}
    </div>
  )
}
