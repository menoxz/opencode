/**
 * `Icon` — le jeu de pictogrammes de l'interface, adossé à **Lucide** (`lucide-solid`, ISC).
 *
 * **Pourquoi une bibliothèque après l'avoir écrit à la main.** Seize pictogrammes tenaient dans un
 * fichier ; les écrans à venir (réglages, permissions, outils, diff, terminal) en demandent trente à
 * quarante. Une collection artisanale se juge sur un dessin, un jeu cohérent se juge sur l'ensemble :
 * même grille, mêmes extrémités, même poids de trait. C'est ce que Lucide apporte, et son paquet
 * Solid est officiel — pas un portage communautaire.
 *
 * **Pourquoi des imports par icône.** `lucide-solid/icons/<nom>` sert un module par pictogramme ;
 * l'import depuis la racine fonctionnerait aussi, mais le sous-chemin garantit qu'aucun autre dessin
 * n'entre dans le bundle, quel que soit le réglage du tas.
 *
 * Quatre règles, inchangées :
 *  - **un seul composant**, un nom par pictogramme : pas d'export par icône. Le nom est celui du
 *    **produit** (`sliders`, `caret`), pas celui de la bibliothèque (`sliders-horizontal`,
 *    `triangle-right`) — changer de fournisseur reste une modification de ce fichier ;
 *  - `color: currentColor` : la couleur vient de la ligne qui porte l'icône (`.ui-icon` dans
 *    `measures.css`), jamais du dessin ;
 *  - **aucune icône décorative** : chacune accompagne une action ou une appartenance ;
 *  - **un seul poids de trait**, identique à l'ancien jeu : voir `STROKE` ci-dessous.
 *
 * **Taille par défaut : 18 px.** Mesuré le 2026-11-03 : à 16 px, à côté d'un libellé de 14 px, le
 * pictogramme se lit comme une puce plutôt que comme un repère.
 */

import type { LucideIcon } from "lucide-solid"
import ArrowLeft from "lucide-solid/icons/arrow-left"
import ArrowUp from "lucide-solid/icons/arrow-up"
import ChevronsLeft from "lucide-solid/icons/chevrons-left"
import Clock from "lucide-solid/icons/clock"
import Copy from "lucide-solid/icons/copy"
import Folder from "lucide-solid/icons/folder"
import FolderPlus from "lucide-solid/icons/folder-plus"
import LayoutGrid from "lucide-solid/icons/layout-grid"
import Pencil from "lucide-solid/icons/pencil"
import Plus from "lucide-solid/icons/plus"
import Puzzle from "lucide-solid/icons/puzzle"
import RefreshCw from "lucide-solid/icons/refresh-cw"
import Search from "lucide-solid/icons/search"
import SlidersHorizontal from "lucide-solid/icons/sliders-horizontal"
import Trash from "lucide-solid/icons/trash"
import TriangleRight from "lucide-solid/icons/triangle-right"
import { Dynamic } from "solid-js/web"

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

/**
 * Le poids du trait : **2,1** sur la grille de 24 de Lucide, soit 1,575 px rendus à 18 px.
 *
 * Ce n'est pas un réglage, c'est une conservation. L'ancien jeu était tracé sur une grille de 16 avec
 * `stroke-width: 1,4` ; rendu à 18 px, il pesait 1,4 × 18/16 = 1,575 px. Lucide dessine sur 24 et se
 * rend à 18 : 2,1 × 18/24 = 1,575 px. Le même trait, sur une autre grille — les pictogrammes changent
 * de dessin, pas de poids.
 */
const STROKE = 2.1

/** La correspondance entre le nom du produit et le dessin de la bibliothèque. */
const GLYPHS: Record<IconName, LucideIcon> = {
  plus: Plus,
  puzzle: Puzzle,
  clock: Clock,
  grid: LayoutGrid,
  folder: Folder,
  "folder-plus": FolderPlus,
  search: Search,
  sliders: SlidersHorizontal,
  // Double chevron vers la gauche : « tout replier ».
  collapse: ChevronsLeft,
  back: ArrowLeft,
  // Flèche vers le haut : envoyer. Une enveloppe dirait « courriel », pas « message ».
  send: ArrowUp,
  refresh: RefreshCw,
  pencil: Pencil,
  trash: Trash,
  copy: Copy,
  /**
   * Triangle de pli, pointe à **droite**. Il ne tourne pas dans son dessin : c'est le CSS qui le fait
   * pivoter de 90° quand le dossier est ouvert (`rail-row.css`), parce qu'une rotation animée se lit
   * comme un mouvement, alors qu'un second dessin apparaîtrait d'un coup.
   */
  caret: TriangleRight,
}

export function Icon(props: { name: IconName; size?: number }) {
  const size = () => props.size ?? 18

  return (
    <Dynamic
      component={GLYPHS[props.name]}
      class="ui-icon"
      size={size()}
      strokeWidth={STROKE}
      aria-hidden="true"
    />
  )
}
