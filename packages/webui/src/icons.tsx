import type { JSX } from "solid-js"
import ArrowUp from "lucide-solid/icons/arrow-up"
import Bot from "lucide-solid/icons/bot"
import Braces from "lucide-solid/icons/braces"
import Check from "lucide-solid/icons/check"
import ChevronRight from "lucide-solid/icons/chevron-right"
import Clock from "lucide-solid/icons/clock"
import Command from "lucide-solid/icons/command"
import Copy from "lucide-solid/icons/copy"
import Ellipsis from "lucide-solid/icons/ellipsis"
import Folder from "lucide-solid/icons/folder"
import FolderPlus from "lucide-solid/icons/folder-plus"
import KeyRound from "lucide-solid/icons/key-round"
import List from "lucide-solid/icons/list"
import PanelLeft from "lucide-solid/icons/panel-left"
import Plus from "lucide-solid/icons/plus"
import Puzzle from "lucide-solid/icons/puzzle"
import Search from "lucide-solid/icons/search"
import Server from "lucide-solid/icons/server"
import Settings from "lucide-solid/icons/settings"
import SlidersHorizontal from "lucide-solid/icons/sliders-horizontal"
import Sparkles from "lucide-solid/icons/sparkles"
import X from "lucide-solid/icons/x"
import Zap from "lucide-solid/icons/zap"
import { toolIcon, toolVerb, type ToolIconName } from "./tool-icons"

/**
 * Système d'icônes (ADR-011).
 *
 * Ce qui a changé, et pourquoi. Mesuré avant : 18 formes dessinées à la main, **un seul**
 * `stroke-width="1.6"` codé en dur sur un `viewBox` 24, et six tailles d'appel distinctes
 * (`11,12,13,14,15,16`). Un trait de 1,6 rendu à 13 px fait **0,87 px** — sous le pixel physique,
 * donc antialiasé en gris mou — et il en fait 1,07 à 16 px. Le poids variait donc de **34 %** d'une
 * icône à l'autre, et toutes étaient sous la grille.
 *
 * Trois règles tiennent ce fichier :
 *
 * 1. **Deux tailles, pas six.** `IconSize` n'admet que 16 et 20. Une taille par icône était la
 *    façon dont six valeurs sont arrivées.
 * 2. **Le trait est calculé, pas choisi.** Il vaut ce qu'il faut pour rendre **1,3 px** à l'écran,
 *    quelle que soit la taille — c'est le poids que les jeux de référence atteignent.
 * 3. **On emprunte ce qui est résolu.** Les concepts universels viennent de Lucide (ISC) : les
 *    redessiner est exactement là où la médiocrité est entrée. Les concepts du domaine — les
 *    familles d'outils — sont dessinés ici, sur la même grille et au même poids.
 */
export type IconSize = 16 | 20

/** Le poids visé à l'écran, en px. */
const RENDERED_STROKE = 1.3

/** Épaisseur à écrire dans le SVG (unités du viewBox 24) pour rendre `RENDERED_STROKE`. */
function strokeFor(px: number): number {
  return Number(((RENDERED_STROKE * 24) / px).toFixed(2))
}

/** La forme des icônes empruntées : `lucide-solid` accepte ces trois propriétés. */
type Borrowed = (props: { size?: number; strokeWidth?: number; class?: string }) => JSX.Element

/**
 * Une icône empruntée, rendue à notre géométrie.
 *
 * `class="glyph"` n'est pas décoratif : c'est le nom que la feuille de style emploie déjà pour
 * colorer et aligner une icône dans son contexte (`.workspace .glyph`, `.new-session .glyph`…).
 */
function borrowed(Shape: Borrowed) {
  return (props: { size?: IconSize }) => {
    const size = () => props.size ?? 16
    return <Shape size={size()} strokeWidth={strokeFor(size())} class="glyph" />
  }
}

/* ---- Concepts universels, empruntés ---- */

/** Nouvelle session, ajout : le signe du geste, le même partout. */
export const PlusIcon = borrowed(Plus)

/** Un workspace : un lieu de travail. */
export const FolderIcon = borrowed(Folder)

/** Ajouter un dossier : le dossier **et** le signe — jamais le signe seul, qui dirait « nouvelle session ». */
export const FolderPlusIcon = borrowed(FolderPlus)

/** Réglages : la roue dentée. */
export const GearIcon = borrowed(Settings)

/** Chercher. */
export const SearchIcon = borrowed(Search)

/** Copier : deux feuilles superposées. */
export const CopyIcon = borrowed(Copy)

/** Fait : le trait de validation. */
export const CheckIcon = borrowed(Check)

/** Échoué : une croix. L'échec se dit, même sans texte (la couleur seule serait muette). */
export const CrossIcon = borrowed(X)

/** Durée. */
export const ClockIcon = borrowed(Clock)

/** Envoyer : la flèche qui monte — ce qui part vers le haut, c'est le message. */
export const SendIcon = borrowed(ArrowUp)

/**
 * Arrêter : un carré **plein**, la seule forme pleine du jeu.
 *
 * Le plein n'est pas décoratif, il porte le sens : une flèche *fait partir*, un carré *fait
 * cesser*. Deux contours voisins se seraient confondus dans un bouton de 30 px ; le plein et le
 * creux, non. Un seul élément, sur la grille, donc le poids reste celui du contrat (ADR-011).
 */
export function StopIcon(props: { size?: IconSize }) {
  const size = () => props.size ?? 16
  return (
    <svg class="glyph" width={size()} height={size()} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <rect x="6" y="6" width="12" height="12" rx="2" />
    </svg>
  )
}

/** Une liste de tours. */
export const ListIcon = borrowed(List)

/** Trois points : l'entrée d'un menu d'actions. Remplace le caractère « … », dont la taille et la
    graisse dépendaient de la police. */
export const EllipsisIcon = borrowed(Ellipsis)

/** Le rail est replié : la forme qui le rouvre. Remplace `☰`, un glyphe de police. */
export const PanelLeftIcon = borrowed(PanelLeft)

/** Le raisonnement de l'agent. */
export const ThinkIcon = borrowed(Sparkles)

/** Le signe de la touche Commande. */
export const CommandIcon = borrowed(Command)

/** Un plugin : une pièce rapportée au harnais. */
export const PluginIcon = borrowed(Puzzle)

/**
 * Chevron : l'état de pli. **Il tourne, il n'est jamais remplacé par un autre dessin** — c'est ce
 * qui distingue un chevron d'une flèche décorative.
 *
 * La rotation est portée par la classe : deux dessins pour un même état (un `▸` et un `▾`) étaient
 * deux formes à maintenir pour une seule information.
 */
export function ChevronIcon(props: { size?: IconSize; open: boolean }) {
  const size = () => props.size ?? 16
  return (
    <span class="chev" classList={{ open: props.open }}>
      <ChevronRight size={size()} strokeWidth={strokeFor(size())} class="glyph" />
    </span>
  )
}

/* =============================================================================
   Concepts du domaine — dessinés ici.

   Ils ne viennent d'aucun jeu parce qu'aucun ne les a : `read`, `subagent`, `plan`, `skill` sont des
   gestes de ce produit. La contrainte est celle des empruntés — `viewBox` 24, coordonnées sur la
   grille 0,5, quatre éléments au plus, trait calculé. À cette taille, un dessin plus fin devient de
   la bouillie : c'est une limite mesurable, pas un choix de goût.
   ============================================================================= */

/** Enveloppe d'une forme dessinée ici : la même géométrie que les empruntées. */
function Glyph(props: { size?: IconSize; class?: string; children: JSX.Element }) {
  const size = () => props.size ?? 16
  return (
    <svg
      class={props.class ?? "glyph"}
      width={size()}
      height={size()}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width={strokeFor(size())}
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      {props.children}
    </svg>
  )
}

const SHAPES: Record<ToolIconName, () => JSX.Element> = {
  read: () => (
    <>
      <path d="M6 3h7l5 5v13H6z" />
      <path d="M13 3v5h5" />
      <path d="M9 13h6M9 17h4" />
    </>
  ),
  write: () => (
    <>
      <path d="M4 20l4-1L19 8l-3-3L5 16z" />
      <path d="M16 5l3 3" />
    </>
  ),
  shell: () => (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M7 10l3 2.5-3 2.5" />
      <path d="M13 15h4" />
    </>
  ),
  search: () => (
    <>
      <circle cx="10.5" cy="10.5" r="6" />
      <path d="M15 15l5.5 5.5" />
    </>
  ),
  subagent: () => (
    <>
      <rect x="3" y="4" width="10" height="7" rx="2" />
      <rect x="11" y="13" width="10" height="7" rx="2" />
      <path d="M8 11v5h3" />
    </>
  ),
  ask: () => (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.5 9.5a2.5 2.5 0 1 1 3 2.5v1.5" />
      <path d="M12.5 17h.01" />
    </>
  ),
  plan: () => (
    <>
      <path d="M3 19V5" />
      <path d="M3 13h4.5l3-6 4 7H21" />
    </>
  ),
  todo: () => (
    <>
      <path d="M4 7h2M9 7h11" />
      <path d="M4 12h2M9 12h11" />
      <path d="M4 17h2M9 17h11" />
    </>
  ),
  skill: () => (
    <>
      <path d="M12 3l2 7 7 2-7 2-2 7-2-7-7-2 7-2z" />
    </>
  ),
  web: () => (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18" />
      <path d="M12 3c3.5 3.5 3.5 14.5 0 18M12 3c-3.5 3.5-3.5 14.5 0 18" />
    </>
  ),
  goal: () => (
    <>
      <path d="M6 21V3" />
      <path d="M6 4h12l-2.5 4L18 12H6" />
    </>
  ),
  generic: () => (
    <>
      <circle cx="12" cy="12" r="4.5" />
    </>
  ),
}

/** Icône d'un outil, choisie par famille. L'infobulle porte le verbe, jamais un nom technique seul. */
export function ToolIcon(props: { tool: string; size?: IconSize }) {
  return <Glyph size={props.size} class="tool-icon">{SHAPES[toolIcon(props.tool)]()}</Glyph>
}

export function toolHint(tool: string): string {
  return `${toolVerb(tool)} · ${tool}`
}

/* =============================================================================
   Icônes de section — les entrées du panneau de réglages.

   Dans une colonne de sept libellés, l'œil cherche une **forme** avant de lire un mot. Ce qui les
   contraint : à 16 px, un dessin de plus de quatre éléments devient de la bouillie. La forme dit la
   **nature** de ce qu'on règle, jamais l'objet — `tools` montre du code, pas une clé à molette : une
   clé à molette dirait « outils » comme un panneau dirait « choses ».

   Toutes empruntées : ce sont des concepts universels, et c'est précisément la moitié du jeu qui
   n'a pas à être redessinée. `plugins` reprend le dessin de `PluginIcon` : la même chose porte la
   même forme au rail et dans le panneau.
   ============================================================================= */

export type SettingIconName = "general" | "behavior" | "tools" | "providers" | "agents" | "mcp" | "plugins"

const SETTING_SHAPES: Record<SettingIconName, Borrowed> = {
  general: SlidersHorizontal,
  behavior: Zap,
  tools: Braces,
  providers: KeyRound,
  agents: Bot,
  mcp: Server,
  plugins: Puzzle,
}

/** L'icône d'une section du panneau de réglages. */
export function SettingIcon(props: { name: SettingIconName; size?: IconSize }) {
  const size = () => props.size ?? 16
  const Shape = SETTING_SHAPES[props.name]
  return <Shape size={size()} strokeWidth={strokeFor(size())} class="glyph" />
}
