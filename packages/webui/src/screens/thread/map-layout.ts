import type { SourceNode } from "../../domain/subagents"

/**
 * La géométrie du canevas de la carte (`D-0034`) — pure, sans DOM.
 *
 * Elle remplace les trois calculs mesurés qui produisaient `F-QA-02` : gouttière, couloir et pas de
 * voie. Il n'y a plus de voie du tout — un nœud est à une position, et une arête relie deux centres.
 * Un sommet qui n'est plus placé par une rangée ne peut donc plus hériter d'un couloir de 4 px.
 *
 * Les **tailles de boîte** sont des constantes, pas des mesures : une position se persiste avant le
 * premier rendu, et une position calculée depuis un `getBoundingClientRect` de nœud non encore monté
 * vaudrait zéro. Le CSS pose la largeur correspondante ; la hauteur est un plancher (le contenu
 * d'un nœud peut la dépasser, la marge basse du canevas l'absorbe).
 */
export type MapPosition = { x: number; y: number }

/** Les positions connues, par identifiant de sommet (session ou `source:<libellé>`). */
export type MapPositions = Record<string, MapPosition>

export type MapBox = { width: number; height: number }
export type MapSize = { width: number; height: number }

/** Le minimum structurel d'une rangée : la position ne lit que l'identité et la profondeur. */
export type LayoutRow = { id: string; depth: number }

/** 240 px = `--space-8 × 5` dans `thread.css` : le nœud agent garde sa prose sur deux lignes. */
export const AGENT_BOX: MapBox = { width: 240, height: 76 }

/** 96 px = `--space-8 × 2` : un carré, comme la maquette A le prescrit pour une source. */
export const SOURCE_BOX: MapBox = { width: 96, height: 96 }

/** Marge du canevas : la même valeur que `--space-5`, pour qu'un nœud ne colle jamais au bord. */
export const MAP_MARGIN = 16

/**
 * De combien un glissement peut dépasser l'étendue actuelle. Sans cette réserve, l'aire se
 * calculerait depuis les nœuds déjà placés : le nœud le plus à droite ne pourrait jamais reculer le
 * bord, et le canevas serait figé à sa première étendue.
 */
export const MAP_GROWTH = 320

/** Plancher de l'aire : une carte étroite plutôt qu'un canevas de 1 px sur un nœud unique. */
export const MAP_MIN: MapSize = { width: 320, height: 200 }

const STEP = 16
const COLUMN_GAP = 16
const SOURCE_GAP = 8

/** Une source est un carré de 96 px : la seule boîte non-agent du canevas. */
export function boxOf(id: string): MapBox {
  return id.startsWith("source:") ? SOURCE_BOX : AGENT_BOX
}

/**
 * Le placement initial, **déterministe** : agents en colonne avec un retrait de 16 px par niveau,
 * sources empilées à droite de leur agent avec 8 px d'écart.
 *
 * Une source lue par plusieurs agents n'a qu'un sommet : elle se place près du **premier** agent de
 * l'ordre des rangées (`agents[0]`), et l'arête de chaque autre agent la rejoint. C'est la seule
 * convention qui ne duplique pas l'identité et qui reste stable quand l'ordre de l'arbre ne change
 * pas.
 */
export function initialLayout(rows: readonly LayoutRow[], sources: readonly SourceNode[]): MapPositions {
  const positions: MapPositions = {}
  let y = MAP_MARGIN
  for (const row of rows) {
    positions[row.id] = { x: MAP_MARGIN + row.depth * STEP, y }
    y += AGENT_BOX.height + COLUMN_GAP
  }
  const ordered = [...sources].sort((a, b) => a.label.localeCompare(b.label))
  for (const row of rows) {
    const box = positions[row.id]
    if (!box) continue
    ordered
      .filter((source) => source.agents[0] === row.id)
      .forEach((source, index) => {
        positions[source.id] = {
          x: box.x + AGENT_BOX.width + SOURCE_GAP,
          y: box.y + index * (SOURCE_BOX.height + SOURCE_GAP),
        }
      })
  }
  return positions
}

/** L'étendue du canevas : le coin bas-droit du sommet le plus éloigné, plus la marge. */
export function canvasSize(positions: MapPositions, boxes: Readonly<Record<string, MapBox>>): MapSize {
  let width = MAP_MIN.width
  let height = MAP_MIN.height
  for (const [id, position] of Object.entries(positions)) {
    const box = boxes[id] ?? AGENT_BOX
    width = Math.max(width, position.x + box.width + MAP_MARGIN)
    height = Math.max(height, position.y + box.height + MAP_MARGIN)
  }
  return { width, height }
}

/** Ramène une position dans l'aire : jamais négative, jamais au-delà du bord bas-droit. */
export function clampPosition(position: MapPosition, box: MapBox, size: MapSize): MapPosition {
  const maxX = Math.max(0, size.width - box.width)
  const maxY = Math.max(0, size.height - box.height)
  return {
    x: Math.min(Math.max(0, Math.round(position.x)), maxX),
    y: Math.min(Math.max(0, Math.round(position.y)), maxY),
  }
}
