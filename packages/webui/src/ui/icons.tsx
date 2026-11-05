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
 *    **produit** (`sliders`, `caret`, `new-session`), pas celui de la bibliothèque
 *    (`sliders-horizontal`, `chevron-right`, `message-square-plus`) — changer de fournisseur reste
 *    une modification de ce fichier ;
 *  - `color: currentColor` : la couleur vient de la ligne qui porte l'icône (`.ui-icon` dans
 *    `measures.css`), jamais du dessin ;
 *  - **aucune icône décorative** : chacune accompagne une action ou une appartenance ;
 *  - **un seul poids de trait**, identique à l'ancien jeu : voir `STROKE` ci-dessous.
 *
 * **Taille par défaut : 18 px.** Mesuré le 2026-11-03 : à 16 px, à côté d'un libellé de 14 px, le
 * pictogramme se lit comme une puce plutôt que comme un repère.
 */

import type { LucideIcon } from "lucide-solid"
import Archive from "lucide-solid/icons/archive"
import ArrowLeft from "lucide-solid/icons/arrow-left"
import ArrowUp from "lucide-solid/icons/arrow-up"
import ChevronRight from "lucide-solid/icons/chevron-right"
import ChevronsLeft from "lucide-solid/icons/chevrons-left"
import Clock from "lucide-solid/icons/clock"
import Copy from "lucide-solid/icons/copy"
import Ellipsis from "lucide-solid/icons/ellipsis"
import Bot from "lucide-solid/icons/bot"
import FileText from "lucide-solid/icons/file-text"
import Paperclip from "lucide-solid/icons/paperclip"
import Mic from "lucide-solid/icons/mic"
import Globe from "lucide-solid/icons/globe"
import ListTodo from "lucide-solid/icons/list-todo"
import Shield from "lucide-solid/icons/shield"
import Terminal from "lucide-solid/icons/terminal"
import Folder from "lucide-solid/icons/folder"
import ImageIcon from "lucide-solid/icons/image"
import FileImage from "lucide-solid/icons/file-image"
import FileCode from "lucide-solid/icons/file-code"
import FileSpreadsheet from "lucide-solid/icons/file-spreadsheet"
import FileArchive from "lucide-solid/icons/file-archive"
import FileAudio from "lucide-solid/icons/file-music"
import FileVideo from "lucide-solid/icons/file-video-camera"
import FileBraces from "lucide-solid/icons/file-braces"
import FileCodeCorner from "lucide-solid/icons/file-code-corner"
import FileTerminal from "lucide-solid/icons/file-terminal"
import FileDigit from "lucide-solid/icons/file-digit"
import FileLock from "lucide-solid/icons/file-lock"
import FileType from "lucide-solid/icons/file-type"
import FileChartLine from "lucide-solid/icons/file-chart-line"
import FileSliders from "lucide-solid/icons/file-sliders"
import FileCog from "lucide-solid/icons/file-cog"
import FolderPlus from "lucide-solid/icons/folder-plus"
import LayoutGrid from "lucide-solid/icons/layout-grid"
import MessageSquarePlus from "lucide-solid/icons/message-square-plus"
import Pencil from "lucide-solid/icons/pencil"
import Plus from "lucide-solid/icons/plus"
import Puzzle from "lucide-solid/icons/puzzle"
import RefreshCw from "lucide-solid/icons/refresh-cw"
import Search from "lucide-solid/icons/search"
import Settings from "lucide-solid/icons/settings"
import SlidersHorizontal from "lucide-solid/icons/sliders-horizontal"
import Square from "lucide-solid/icons/square"
import Trash from "lucide-solid/icons/trash"
import Undo2 from "lucide-solid/icons/undo-2"
import { Dynamic } from "solid-js/web"

export type IconName =
  | "new-session"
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
  | "plus"
  | "trash"
  | "copy"
  | "archive"
  | "settings"
  | "caret"
  | "more"
  | "restore"
  | "stop"
  | "terminal"
  | "globe"
  | "bot"
  | "list"
  | "shield"
  | "file-text"
  | "image"
  | "file-image"
  | "file-code"
  | "file-spreadsheet"
  | "file-archive"
  | "file-audio"
  | "file-video"
  | "file-braces"
  | "file-code-corner"
  | "file-terminal"
  | "file-digit"
  | "file-lock"
  | "file-type"
  | "file-chart-line"
  | "file-sliders"
  | "file-cog"
  | "paperclip"
  | "mic"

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
  /**
   * Pas un `+` : le bouton crée une **conversation**, et un signe « ajouter » dit seulement qu'il se
   * passe quelque chose. La bulle dit l'objet, le `+` dit l'action — et le `+` du dossier
   * (`folder-plus`) garde son sens propre, celui d'ajouter un espace de travail.
   */
  "new-session": MessageSquarePlus,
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
  // Un vrai glyphe, pas un caractère `+` : dans un bouton rond, le caractère s'asseoit sur sa ligne de
  // base et paraît décalé de quelques pixels (mesuré le 2026-11-04). Un tracé se centre exactement.
  plus: Plus,
  trash: Trash,
  copy: Copy,
  // Boîte d'archive : un couvercle et un corps. Ne dit « supprimer » à personne, et se distingue de
  // la corbeille au premier regard — c'est le point, puisque le dossier reste restaurable.
  archive: Archive,
  settings: Settings,
  /**
   * Le **sens du pli**, pas la nature de l'objet : un chevron, comme dans tout arbre de fichiers.
   * Pointe à droite quand le groupe est replié, et c'est le CSS qui le fait pivoter de 90° à
   * l'ouverture (`rail-row.css`) — une rotation animée se lit comme un mouvement, là où un second
   * dessin apparaîtrait d'un coup. Le triangle plein qu'il remplace se lisait comme un « lecture »
   * ou un avertissement à cette taille ; le chevron ne veut dire qu'une chose.
   *
   * La confusion qui avait fait écarter le chevron autrefois n'existe plus : « retour » est
   * maintenant une flèche à hampe (`arrow-left`), pas un chevron.
   */
  caret: ChevronRight,
  /**
   * Les **commandes d'une ligne**, réunies derrière un seul pictogramme. Trois points alignés disent
   * « il y a d'autres commandes ici » sans nommer aucune d'elles — c'est exactement ce qu'on veut
   * d'une ligne de navigation dont le libellé doit rester lisible.
   */
  more: Ellipsis,
  /**
   * Défaire l'archivage, pas « recharger » : une flèche qui revient sur son tracé dit qu'un état
   * précédent redevient vrai. `refresh` (cercle) dirait « actualiser les données », ce qui est autre
   * chose — remettre un dossier dans le rail ne redemande rien au serveur.
   */
  restore: Undo2,
  /**
   * **Arrêter** un tour en cours. Un carré plein est la convention de l'enregistrement et de la
   * lecture depuis des décennies : il dit « ça s'arrête ici », là où une croix dirait « fermer » et
   * une main dirait « attends » — qui est exactement ce que l'agent ne fait pas.
   */
  stop: Square,
  /**
   * Les cinq familles d'outils du fil (`screens/thread/model.ts#toolIcon`). Une icône par **famille**,
   * pas par outil : il y a plus de cinquante outils dans le harnais, et une icône par nom serait une
   * planche de pictogrammes que personne n'apprend. Huit familles se reconnaissent d'un coup d'œil.
   */
  terminal: Terminal,
  globe: Globe,
  bot: Bot,
  list: ListTodo,
  shield: Shield,
  "file-text": FileText,
  // Une image jointe ou listée se reconnaît à son pictogramme, pas à son extension : dans une liste qui
  // défile, `logo` et `logo.png` ne se distinguent que par l'icône.
  image: ImageIcon,
  // Une famille par nature de fichier (`domain/glyph.ts` décide laquelle) : le tracé dit ce qu'est le
  // fichier avant qu'on lise son nom dans une liste qui défile.
  "file-image": FileImage,
  "file-code": FileCode,
  "file-spreadsheet": FileSpreadsheet,
  "file-archive": FileArchive,
  "file-audio": FileAudio,
  "file-video": FileVideo,
  "file-braces": FileBraces,
  "file-code-corner": FileCodeCorner,
  "file-terminal": FileTerminal,
  "file-digit": FileDigit,
  "file-lock": FileLock,
  "file-type": FileType,
  "file-chart-line": FileChartLine,
  "file-sliders": FileSliders,
  "file-cog": FileCog,
  paperclip: Paperclip,
  mic: Mic,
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
