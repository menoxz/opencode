import type { JSX } from "solid-js"

/**
 * `FieldRow` — une ligne de réglage : **libellé à gauche, contrôle à droite, description dessous**.
 *
 * C'est la grammaire qui a valu 12/15 à l'écran de réglages, le meilleur du produit le 2026-11-03.
 * Elle était enfouie dans un fichier de 569 lignes avec quatre autres variantes ; elle est ici la
 * seule façon de poser un champ, ce qui rend la cohérence mécanique plutôt que volontaire.
 *
 * `wide` renverse la disposition quand le contrôle a besoin de la largeur : la description passe
 * sous le libellé, et le contrôle prend la ligne suivante. Deux dispositions, pas cinq.
 */
export function FieldRow(props: {
  label: string
  desc?: string
  wide?: boolean
  children?: JSX.Element
}) {
  return (
    <div class="settings-field" classList={{ "is-wide": props.wide }}>
      <div class="settings-field-text">
        <span class="settings-field-label">{props.label}</span>
        {props.desc ? <span class="settings-field-desc">{props.desc}</span> : null}
      </div>
      <div class="settings-field-control">{props.children}</div>
    </div>
  )
}
