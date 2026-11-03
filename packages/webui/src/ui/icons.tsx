/**
 * `Icon` — le jeu de pictogrammes de l'interface, tracé en 16 × 16 sur une grille de 16.
 *
 * Il est écrit à la main pour deux raisons : le jeu précédent a été supprimé avec le reste le
 * 2026-11-03, et une colonne de navigation qui n'affiche que des mots se lit comme une liste de
 * texte sans hiérarchie — la référence (DSH) marque chaque ligne par un pictogramme.
 *
 * **Taille par défaut : 18 px.** Mesuré le 2026-11-03 : à 16 px, à côté d'un libellé de 14 px, le
 * pictogramme se lit comme une puce plutôt que comme un repère. Le tracé reste sur la grille de 16
 * (viewBox), seule la taille rendue change — l'épaisseur du trait suit, donc rien ne s'épaissit.
 *
 * Quatre règles, et c'est tout :
 *  - **un seul composant**, un nom par pictogramme : pas d'export par icône ;
 *  - `stroke: currentColor` : la couleur vient de la ligne qui porte l'icône, jamais du fichier ;
 *  - **aucune icône décorative** : chacune accompagne une action ou une appartenance ;
 *  - trait à 1,4 sur la grille de 16 : plus fin, il disparaît sur un fond sombre ; plus épais, il
 *    bouche les contre-formes (mesuré sur `sliders`, illisible à 1,8).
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
  | "back"
  | "send"
  | "refresh"
  | "pencil"
  | "trash"
  | "copy"
  | "caret"

const PATHS: Record<IconName, string> = {
  plus: "M8 3.4v9.2M3.4 8h9.2",
  // Pièce de puzzle : carré à bosse, une à droite, une en bas.
  puzzle:
    "M5.3 3.6h2.1a1.2 1.2 0 0 1 2.4 0h1.1v2.1a1.2 1.2 0 0 0 0 2.4v2.3H8.6a1.2 1.2 0 0 0-2.4 0H5.3V8.1a1.2 1.2 0 0 1 0-2.4z",
  clock: "M8 2.7a5.3 5.3 0 1 0 0 10.6A5.3 5.3 0 0 0 8 2.7zM8 5.3v3.1l2 1.2",
  grid: "M3.2 3.2h3.9v3.9H3.2zM8.9 3.2h3.9v3.9H8.9zM3.2 8.9h3.9v3.9H3.2zM8.9 8.9h3.9v3.9H8.9z",
  folder:
    "M2.7 5.7A1.5 1.5 0 0 1 4.2 4.2h2l1.2 1.5h4.4a1.5 1.5 0 0 1 1.5 1.5v4.6a1.5 1.5 0 0 1-1.5 1.5H4.2a1.5 1.5 0 0 1-1.5-1.5z",
  "folder-plus":
    "M2.7 5.7A1.5 1.5 0 0 1 4.2 4.2h2l1.2 1.5h4.4a1.5 1.5 0 0 1 1.5 1.5v4.6a1.5 1.5 0 0 1-1.5 1.5H4.2a1.5 1.5 0 0 1-1.5-1.5zM8 7.7v3.2M6.4 9.3h3.2",
  search: "M7.3 2.9a4.4 4.4 0 1 0 0 8.8 4.4 4.4 0 0 0 0-8.8zM10.5 10.5l2.9 2.9",
  // Deux réglettes et leurs curseurs : la forme se lit encore à 14 px, contrairement à trois traits.
  sliders: "M2.6 5.4h10.8M2.6 10.6h10.8M6 3.6v3.6M10 8.8v3.6",
  // Double chevron vers la gauche : « tout replier ». Une barre et une flèche se lisaient comme un
  // glyphe « |< » à cette taille — constaté sur la capture du 2026-11-03.
  collapse: "M9.6 4.4 6.1 8l3.5 3.6M13.2 4.4 9.7 8l3.5 3.6",
  // Chevron vers la gauche : retour à l'accueil depuis un fil.
  back: "M9.8 3.6 5.4 8l4.4 4.4M5.6 8h7.2",
  // Flèche vers le haut : envoyer. Une enveloppe dirait « courriel », pas « message ».
  send: "M8 13V3.4M4.4 7 8 3.4 11.6 7",
  // Flèche circulaire : recharger. Le trait est interrompu pour rester lisible à 16 px.
  refresh: "M12.9 8a4.9 4.9 0 1 1-1.5-3.5M12.9 3.1v2.4h-2.4",
  // Crayon : renommer. Corps oblique + pointe, lisible à 14 px.
  pencil: "M10.6 2.9l2.5 2.5-7.3 7.3-3 .5.5-3z",
  // Corbeille : supprimer. Couvercle, corps, deux traits intérieurs.
  trash: "M3.2 4.8h9.6M6.4 4.8V3.4h3.2v1.4M4.6 4.8l.6 8.1h5.6l.6-8.1M6.9 7.2v3.4M9.1 7.2v3.4",
  // Deux feuilles : copier.
  copy: "M5.6 5.6h6.8v7.2H5.6zM3.6 10.4V3.2h7.2",
  /**
   * Triangle de pli, pointe à **droite**. Il ne tourne pas dans son tracé : c'est le CSS qui le fait
   * pivoter de 90° quand le dossier est ouvert, parce qu'une rotation animée se lit comme un
   * mouvement, alors qu'un second tracé apparaîtrait d'un coup. Le tracé est fermé pour donner un
   * triangle plein plutôt qu'un chevron — à 18 px, le chevron se confond avec le chevron « retour ».
   */
  caret: "M6.2 4.4 10.4 8l-4.2 3.6z",
}

export function Icon(props: { name: IconName; size?: number }) {
  const size = () => props.size ?? 18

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
