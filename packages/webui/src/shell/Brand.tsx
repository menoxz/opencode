/**
 * `Brand` — le vrai logo d'opencode, repris de `packages/identity/mark.svg`.
 *
 * Ce n'est pas un dessin approximatif : ce sont les deux tracés officiels du dépôt, aux mêmes
 * coordonnées (`viewBox` 0 0 512 512), avec les mêmes valeurs — `#5A5858` pour le carré intérieur et
 * blanc pour le cadre. On ne reprend **pas** le rectangle de fond `#131010` de l'asset : sur la
 * surface du rail il ne se distingue pas et ajoute un aplat inutile.
 *
 * Le composant est en ligne plutôt qu'en fichier servi : le logo pèse 300 octets, et un asset
 * séparé ajouterait une requête, un chemin public à maintenir, et un risque de 404 silencieux.
 */
export function Brand(props: { size?: number }) {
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
