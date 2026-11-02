import { For } from "solid-js"
import type { JSX } from "solid-js"
import {
  CheckIcon,
  ChevronIcon,
  ClockIcon,
  CommandIcon,
  CopyIcon,
  CrossIcon,
  EllipsisIcon,
  FolderIcon,
  FolderPlusIcon,
  GearIcon,
  ListIcon,
  PanelLeftIcon,
  PluginIcon,
  PlusIcon,
  SearchIcon,
  SendIcon,
  SettingIcon,
  ThinkIcon,
  ToolIcon,
  type IconSize,
  type SettingIconName,
} from "./icons"

/**
 * La planche du jeu d'icônes (ADR-011), sur `/icons` en développement.
 *
 * **Pourquoi elle existe.** Un jeu d'icônes ne se juge pas icône par icône dans son contexte : à
 * l'écran, chacune est vue une fois, dans une taille, sur un fond. Un jeu se juge **comme un jeu** —
 * est-ce que deux formes se confondent, est-ce que le poids est le même partout, est-ce qu'une forme
 * empruntée et une forme dessinée ici se lisent comme une famille. C'est cette comparaison que la
 * planche permet, et rien d'autre.
 *
 * **Pourquoi en développement seulement.** Ce n'est pas une page du produit : c'est un instrument de
 * revue. La livrer en production ajouterait une surface à maintenir pour un écran que personne
 * n'ouvre.
 */

const UNIVERSAL: Array<[string, (props: { size?: IconSize }) => JSX.Element]> = [
  ["Plus — créer, ajouter", PlusIcon],
  ["Folder — un workspace", FolderIcon],
  ["FolderPlus — ajouter un dossier", FolderPlusIcon],
  ["Gear — réglages", GearIcon],
  ["Search — chercher", SearchIcon],
  ["Copy — copier", CopyIcon],
  ["Check — fait", CheckIcon],
  ["Cross — échec, fermer", CrossIcon],
  ["Clock — durée", ClockIcon],
  ["Send — envoyer", SendIcon],
  ["List — une liste", ListIcon],
  ["Ellipsis — actions d'une ligne", EllipsisIcon],
  ["PanelLeft — rouvrir le rail", PanelLeftIcon],
  ["Think — le raisonnement", ThinkIcon],
  ["Command — la touche", CommandIcon],
  ["Plugin — une pièce rapportée", PluginIcon],
]

const SECTIONS: SettingIconName[] = ["general", "behavior", "tools", "providers", "agents", "mcp", "plugins"]

/** Les familles d'outil : les seules formes dont ce dépôt est responsable. */
const TOOLS = ["read", "write", "bash", "grep", "task", "question", "turn_plan", "todowrite", "skill", "webfetch", "complete_objective", "inconnu"]

const SIZES: IconSize[] = [16, 20]

export function IconsGallery() {
  return (
    <div class="icons-gallery">
      <h1>Icônes</h1>
      <p class="gallery-note">
        Deux tailles, un seul poids rendu (1,3 px). Les formes universelles viennent de Lucide ; celles
        du domaine sont dessinées ici, sur la même grille.
      </p>

      <h2>Concepts universels</h2>
      <ul class="gallery-grid">
        <For each={UNIVERSAL}>
          {([label, Icon]) => (
            <li>
              <span class="gallery-samples">
                <For each={SIZES}>{(size) => <Icon size={size} />}</For>
              </span>
              <span class="gallery-label">{label}</span>
            </li>
          )}
        </For>
      </ul>

      <h2>Chevron — un trait, deux angles</h2>
      <ul class="gallery-grid">
        <li>
          <span class="gallery-samples">
            <ChevronIcon size={16} open={false} />
            <ChevronIcon size={16} open={true} />
          </span>
          <span class="gallery-label">replié · déplié (rotation, jamais un autre dessin)</span>
        </li>
      </ul>

      <h2>Familles d'outil — dessinées ici</h2>
      <ul class="gallery-grid">
        <For each={TOOLS}>
          {(tool) => (
            <li>
              <span class="gallery-samples">
                <For each={SIZES}>{(size) => <ToolIcon tool={tool} size={size} />}</For>
              </span>
              <span class="gallery-label">{tool}</span>
            </li>
          )}
        </For>
      </ul>

      <h2>Réglages</h2>
      <ul class="gallery-grid">
        <For each={SECTIONS}>
          {(name) => (
            <li>
              <span class="gallery-samples">
                <For each={SIZES}>{(size) => <SettingIcon name={name} size={size} />}</For>
              </span>
              <span class="gallery-label">{name}</span>
            </li>
          )}
        </For>
      </ul>
    </div>
  )
}
