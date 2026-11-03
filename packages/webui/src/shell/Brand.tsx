/**
 * `Brand` — la marque opencodev2 dans le rail.
 *
 * **La marque** : les deux tracés de `packages/identity/mark.svg`, aux coordonnées d'origine.
 *
 * **Le mot** : `public/brand/opencodev2.svg`, généré depuis
 * `packages/ui/src/v2/components/wordmark-v2.tsx` — le seul wordmark du dépôt qui porte le « v2 ».
 *
 * Ce SVG est une **version simplifiée**, et c'est le point : le composant d'origine n'a qu'un seul
 * calque, à `opacity: 0.16`, chaque tracé à `opacity: 0.7`, derrière un filtre d'ombre et un masque
 * en dégradé — soit 0,11 d'opacité réelle. C'est un motif de fond décoratif, pas un logo : à hauteur
 * de rail il ne se lit pas. Le fichier généré retire ces trois atténuations et fixe la couleur.
 *
 * Les trois essais précédents, pour mémoire : l'art ASCII de la CLI exige des cellules entières que le
 * navigateur ne garantit pas ; `opencode-wordmark-dark.svg` n'a pas de « v2 » ; `WordmarkV2` tel quel
 * est illisible à 16 px.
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
      <img class="brand-wordmark" src="/brand/opencodev2.svg" alt="opencodev2" width="101" height="18" />
    </>
  )
}
