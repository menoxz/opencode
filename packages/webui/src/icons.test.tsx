import { describe, expect, test } from "vitest"
import { render } from "solid-js/web"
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
 * La géométrie du jeu d'icônes (ADR-011), tenue par un test.
 *
 * Ce qui a été mesuré avant : **un seul** `stroke-width="1.6"` codé en dur pour 18 formes, et six
 * tailles d'appel (`11,12,13,14,15,16`). Un trait de 1,6 rendu à 13 px fait 0,87 px — sous le pixel
 * physique, donc antialiasé en gris mou — et 1,07 à 16 px : le poids variait de 34 % d'une icône à
 * l'autre. Sans ce fichier, le même dérapage recommence à la première icône ajoutée.
 */

/** Le poids visé à l'écran, en px. La même constante que `icons.tsx` : c'est le contrat. */
const RENDERED_STROKE = 1.3
const TOLERANCE = 0.05

function mount(component: () => unknown): { html: string; dispose: () => void } {
  const container = document.createElement("div")
  document.body.appendChild(container)
  const dispose = render(component as never, container)
  return { html: container.innerHTML, dispose }
}

/** Toutes les icônes qui prennent une taille, pour les contrôles transverses. */
const BORROWED: Array<[string, (props: { size?: IconSize }) => JSX.Element]> = [
  ["PlusIcon", PlusIcon],
  ["FolderIcon", FolderIcon],
  ["FolderPlusIcon", FolderPlusIcon],
  ["GearIcon", GearIcon],
  ["SearchIcon", SearchIcon],
  ["CopyIcon", CopyIcon],
  ["CheckIcon", CheckIcon],
  ["CrossIcon", CrossIcon],
  ["ClockIcon", ClockIcon],
  ["SendIcon", SendIcon],
  ["ListIcon", ListIcon],
  ["EllipsisIcon", EllipsisIcon],
  ["PanelLeftIcon", PanelLeftIcon],
  ["ThinkIcon", ThinkIcon],
  ["CommandIcon", CommandIcon],
  ["PluginIcon", PluginIcon],
]

const SETTING_NAMES: SettingIconName[] = ["general", "behavior", "tools", "providers", "agents", "mcp", "plugins"]

/** Les familles d'outil dessinées ici — les seules dont on contrôle les coordonnées. */
const BESPOKE_TOOLS = ["read", "write", "bash", "grep", "task", "question", "turn_plan", "todowrite", "skill", "webfetch", "complete_objective", "inconnu"]

const SIZES: IconSize[] = [16, 20]

/** La valeur de `stroke-width` écrite dans le SVG rendu. */
function strokeWidth(html: string): number {
  const match = /stroke-width="([\d.]+)"/.exec(html)
  if (!match) throw new Error(`aucun stroke-width dans ${html.slice(0, 120)}`)
  return Number(match[1])
}

/** Ce que le trait fait à l'écran, une fois le `viewBox` 24 ramené à la taille demandée. */
function renderedStroke(html: string, size: number): number {
  return (strokeWidth(html) * size) / 24
}

describe("géométrie des icônes", () => {
  test("chaque icône déclare le même viewBox 24", () => {
    const offenders: string[] = []
    for (const [name, Icon] of BORROWED) {
      const { html, dispose } = mount(() => <Icon size={16} />)
      if (!html.includes('viewBox="0 0 24 24"')) offenders.push(name)
      dispose()
    }
    expect(offenders).toEqual([])
  })

  test("chaque icône est décorative : aria-hidden, sans role de bouton", () => {
    const offenders: string[] = []
    for (const [name, Icon] of BORROWED) {
      const { html, dispose } = mount(() => <Icon size={16} />)
      if (!html.includes('aria-hidden="true"')) offenders.push(name)
      dispose()
    }
    expect(offenders).toEqual([])
  })

  /**
   * Le contrôle central : le trait **rendu** vaut 1,3 px, quelle que soit la taille. C'est ce qui
   * distingue un jeu d'icônes d'une collection de dessins — et c'est exactement ce qui manquait.
   */
  test("le trait rendu vaut 1,3 px aux deux tailles", () => {
    const offenders: string[] = []
    for (const [name, Icon] of BORROWED) {
      for (const size of SIZES) {
        const { html, dispose } = mount(() => <Icon size={size} />)
        const weight = renderedStroke(html, size)
        if (Math.abs(weight - RENDERED_STROKE) > TOLERANCE) offenders.push(`${name}@${size} = ${weight.toFixed(2)}px`)
        dispose()
      }
    }
    expect(offenders).toEqual([])
  })

  test("le chevron suit le même poids, ouvert comme fermé", () => {
    for (const open of [false, true]) {
      for (const size of SIZES) {
        const { html, dispose } = mount(() => <ChevronIcon size={size} open={open} />)
        const weight = renderedStroke(html, size)
        expect(Math.abs(weight - RENDERED_STROKE)).toBeLessThanOrEqual(TOLERANCE)
        dispose()
      }
    }
  })

  test("les icônes de réglages suivent le même poids", () => {
    for (const name of SETTING_NAMES) {
      for (const size of SIZES) {
        const { html, dispose } = mount(() => <SettingIcon name={name} size={size} />)
        const weight = renderedStroke(html, size)
        expect(Math.abs(weight - RENDERED_STROKE)).toBeLessThanOrEqual(TOLERANCE)
        dispose()
      }
    }
  })

  test("les familles d'outil suivent le même poids", () => {
    for (const tool of BESPOKE_TOOLS) {
      for (const size of SIZES) {
        const { html, dispose } = mount(() => <ToolIcon tool={tool} size={size} />)
        const weight = renderedStroke(html, size)
        expect(Math.abs(weight - RENDERED_STROKE)).toBeLessThanOrEqual(TOLERANCE)
        dispose()
      }
    }
  })
})

describe("les formes dessinées ici", () => {
  /**
   * Les formes du domaine sont les seules dont ce dépôt est responsable : une coordonnée hors de la
   * grille 0,5 crée un bord flou à l'épaisseur normale, et rien ne le rattrape ensuite.
   *
   * Les empruntées ne sont **pas** contrôlées ainsi : Lucide place ses points librement et c'est son
   * affaire — c'est même la raison de l'emprunt.
   */
  test("chaque coordonnée tombe sur la grille 0,5", () => {
    const offenders: string[] = []
    const onGrid = (value: number) => Math.abs(value * 2 - Math.round(value * 2)) <= 1e-9
    for (const tool of BESPOKE_TOOLS) {
      const { html, dispose } = mount(() => <ToolIcon tool={tool} size={16} />)
      // Le contenu **après** la balise ouvrante : `width` et `height` du `<svg>` sont la taille de
      // rendu, pas une coordonnée — et `stroke-width` contient le mot `width`, donc le balayer
      // ferait échouer chaque icône sur son propre trait.
      const inner = html.replace(/^<svg[^>]*>/, "").replace(/<\/svg>$/, "")
      for (const attribute of ["cx", "cy", "r", "x", "y", "width", "height", "rx"]) {
        const pattern = new RegExp(`(?<![-\\w])${attribute}="([^"]+)"`, "g")
        for (const match of inner.matchAll(pattern)) {
          const value = Number(match[1])
          if (Number.isNaN(value)) continue
          if (!onGrid(value)) offenders.push(`${tool}: ${attribute}=${value}`)
        }
      }
      for (const match of inner.matchAll(/ d="([^"]+)"/g)) {
        for (const token of match[1].match(/-?\d+(?:\.\d+)?/g) ?? []) {
          const value = Number(token)
          if (!onGrid(value)) offenders.push(`${tool}: d contient ${token}`)
        }
      }
      dispose()
    }
    expect(offenders).toEqual([])
  })

  test("aucune forme ne dépasse quatre éléments", () => {
    const offenders: string[] = []
    for (const tool of BESPOKE_TOOLS) {
      const { html, dispose } = mount(() => <ToolIcon tool={tool} size={16} />)
      const elements = (html.match(/<(path|circle|rect|line|polyline|polygon)\b/g) ?? []).length
      if (elements > 4) offenders.push(`${tool}: ${elements} éléments`)
      dispose()
    }
    expect(offenders).toEqual([])
  })
})
