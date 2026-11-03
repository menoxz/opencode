/**
 * `Icon` — le jeu d'icônes de l'interface, tracé en 16 × 16 sur une grille de 16.
 *
 * Il existe parce que la sidebar en a besoin d'un : la référence (DSH) marque chaque ligne par un
 * pictogramme, et une colonne de navigation qui n'affiche que des mots se lit comme une liste de
 * texte sans hiérarchie. Le jeu précédent a été supprimé avec le reste le 2026-11-03 ; celui-ci est
 * écrit à la main, donc il n'y a **aucune dépendance** d'icônes à ajouter.
 *
 * Trois règles :
 *  - un seul composant, un nom par pictogramme : pas d'export par icône ;
 *  - `stroke` à `currentColor`, donc la couleur vient de la ligne qui la porte, jamais du fichier ;
 *  - aucune icône décorative : chacune accompagne une action ou une appartenance.
 */

export type IconName =
  | "plus"
  | "puzzle"
  | "clock"
  | "grid"
  | "folder"
  | "folder-plus"
  | "search"
  | "sliders"
  | "collapse"
  | "sparkle"
  | "person"

const PATHS: Record<IconName, string> = {
  plus: "M8 3.25v9.5M3.25 8h9.5",
  // Pièce de puzzle : un carré, une bosse à droite, une en bas.
  puzzle:
    "M5.25 3.5h2.1a1.15 1.15 0 1 1 2.3 0h1.1v2.1a1.15 1.15 0 1 0 0 2.3v2.1h-2.1a1.15 1.15 0 1 1-2.3 0h-1.1V7.9a1.15 1.15 0 1 0 0-2.3z",
  clock: "M8 2.6a5.4 5.4 0 1 0 0 10.8A5.4 5.4 0 0 0 8 2.6zM8 5.2v3.1l2.1 1.25",
  grid: "M3.1 3.1h4v4h-4zM8.9 3.1h4v4h-4zM3.1 8.9h4v4h-4zM8.9 8.9h4v4h-4z",
  folder: "M2.6 5.6A1.5 1.5 0 0 1 4.1 4.1h2.1l1.2 1.5h4.5a1.5 1.5 0 0 1 1.5 1.5v4.8a1.5 1.5 0 0 1-1.5 1.5H4.1a1.5 1.5 0 0 1-1.5-1.5z",
  "folder-plus": "M2.6 5.6A1.5 1.5 0 0 1 4.1 4.1h2.1l1.2 1.5h4.5a1.5 1.5 0 0 1 1.5 1.5v4.8a1.5 1.5 0 0 1-1.5 1.5H4.1a1.5 1.5 0 0 1-1.5-1.5zM8 7.6v3.2M6.4 9.2h3.2",
  search: "M7.2 2.8a4.4 4.4 0 1 0 0 8.8 4.4 4.4 0 0 0 0-8.8zM10.4 10.4l3 3",
  sliders: "M2.6 5.5h10.8M2.6 10.5h10.8M6.2 5.5a1.2 1.2 0 1 0 0-.01zM9.8 10.5a1.2 1.2 0 1 0 0-.01z",
  collapse: "M6.2 3v10M12.6 6.2 9.8 8l2.8 1.8",
  sparkle: "M8 2.4l1.35 3.5 3.5 1.35-3.5 1.35L8 12.1 6.65 8.6 3.15 7.25l3.5-1.35z",
  person: "M8 2.9a2.35 2.35 0 1 0 0 4.7 2.35 2.35 0 0 0 0-4.7zM3.6 13.2a4.4 4.4 0 0 1 8.8 0",
}

export function Icon(props: { name: IconName; size?: number }) {
  const size = () => props.size ?? 16

  return (
    <svg
      class="ui-icon"
      width={size()}
      height={size()}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      stroke-width="1.4"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[props.name]} />
    </svg>
  )
}
