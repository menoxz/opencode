import { attachmentToken } from "./attachments"

/**
 * Le contenu d'un champ de saisie, **découpé** : du texte et des pièces jointes.
 *
 * Un `<textarea>` ne sait afficher que du texte : la pastille y redevenait `[[photo.png]]` dès qu'on
 * tapait dedans (constaté le 2026-11-04). Le champ est donc un document minimal — une suite de nœuds —
 * dont ce module est la forme pure, testable sans DOM.
 *
 * Il n'y a **que deux sortes de nœuds** : du texte et une pièce jointe. Ajouter du gras ou des titres
 * ici serait une erreur : le champ sert à écrire une demande, pas à mettre en page un document.
 */
export type FieldNode = { kind: "text"; text: string } | { kind: "attach"; name: string }

/** Le jeton tel qu'il apparaît dans le texte envoyé au serveur : `[[photo.png]]`. */
const TOKEN = /\[\[([^\]]+)\]\]/g

/** Découpe un texte brut en nœuds. Un crochet non fermé reste du texte. */
export function splitField(text: string): FieldNode[] {
  const nodes: FieldNode[] = []
  let last = 0
  for (const match of text.matchAll(TOKEN)) {
    const at = match.index ?? 0
    if (at > last) nodes.push({ kind: "text", text: text.slice(last, at) })
    nodes.push({ kind: "attach", name: match[1] })
    last = at + match[0].length
  }
  if (last < text.length) nodes.push({ kind: "text", text: text.slice(last) })
  return nodes
}

/**
 * Recompose le texte : c'est **la** valeur envoyée au serveur.
 *
 * Deux pièces jointes voisines restent séparées par une espace, sinon `[[a.png]][[b.png]]` se relit
 * comme un seul jeton au découpage suivant.
 */
export function serializeField(nodes: readonly FieldNode[]): string {
  return nodes
    .map((node) => (node.kind === "attach" ? attachmentToken(node.name) : node.text))
    .join("")
    .replace(/\n{3,}/g, "\n\n")
}

/** Le texte avant le curseur, pour les déclencheurs `@` et `/`. */
export function textBefore(nodes: readonly FieldNode[], cursor: number): string {
  return serializeField(nodes).slice(0, cursor)
}
