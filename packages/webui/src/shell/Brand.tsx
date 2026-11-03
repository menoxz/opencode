import { WordmarkV2 } from "./wordmark-v2"

/**
 * `Brand` — la marque opencode telle qu'elle existe dans le dépôt.
 *
 * Deux éléments, tous deux **vectoriels** :
 *  - la marque : les deux tracés de `packages/identity/mark.svg`, aux coordonnées d'origine ;
 *  - le wordmark : `packages/console/app/src/asset/brand/opencode-wordmark-dark.svg`, copié dans
 *    `public/brand/` — c'est celui que les surfaces web du projet utilisent déjà.
 *
 * **Pourquoi pas l'art ASCII de la CLI** (`packages/opencode/src/cli/logo.ts`, essayé d'abord) : ses
 * blocs `█ ▀ ▄` exigent des cellules **entières**. À 7 px, une police monospace avance de 0,6 em, soit
 * 4,2 px par caractère, et une interligne de 1,05 donne 7,35 px par ligne. Ces deux fractions
 * produisent des coutures horizontales et un décalage progressif des colonnes — mesuré à l'écran le
 * 2026-11-03 : le mot se lit « en pixels décalés ». Un terminal garantit la cellule carrée ; le
 * navigateur non. L'art ASCII reste donc dans la CLI, là où il est exact.
 */
export function Mark(props: { size?: number }) {
  const size = () => props.size ?? 20

  return (
    <svg
      class="brand-mark"
      width={size()}
      height={size()}
      viewBox="0 0 512 512"
      fill="none"
      role="img"
      aria-label="opencode"
    >
      <path d="M320 224V352H192V224H320Z" fill="#5A5858" />
      <path
        fill-rule="evenodd"
        clip-rule="evenodd"
        d="M384 416H128V96H384V416ZM320 160H192V352H320V160Z"
        fill="currentColor"
      />
    </svg>
  )
}

export function Brand(props: { size?: number }) {
  return (
    <>
      <Mark size={props.size ?? 20} />
      {/* Le wordmark **v2** du projet : `packages/ui/src/v2/components/wordmark-v2.tsx`, copié tel
          quel. Il porte le « v2 » — l'asset `opencode-wordmark-dark.svg` s'arrête à « opencode ».
          C'est un SVG à `currentColor`, donc il suit la couleur du texte sans retouche. */}
      <WordmarkV2 class="brand-wordmark" />
    </>
  )
}
