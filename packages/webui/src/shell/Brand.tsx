/**
 * `Brand` — la marque opencode, telle qu'elle existe **déjà** dans le dépôt.
 *
 * Deux éléments, repris sans invention :
 *  - la **marque** : les deux tracés de `packages/identity/mark.svg`, aux mêmes coordonnées
 *    (`viewBox` 0 0 512 512), `#5A5858` pour le carré intérieur et `currentColor` pour le cadre ;
 *  - le **wordmark ASCII** : `packages/opencode/src/cli/logo.ts`, lignes `logo.left` et `logo.right`
 *    aplaties par la même transformation que la CLI (`_`→espace, `^`→`▀`, `~`→espace), puis jointes
 *    par une espace. C'est exactement ce que le terminal affiche.
 *
 * Le mot est décoratif : il est exposé comme une image nommée (`role="img"` + `aria-label`), sinon un
 * lecteur d'écran épellerait les blocs un par un.
 */

const LEFT = [
  "                   ",
  "█▀▀█ █▀▀█ █▀▀█ █▀▀▄",
  "█__█ █__█ █^^^ █__█",
  "▀▀▀▀ █▀▀▀ ▀▀▀▀ ▀~~▀",
]

const RIGHT = [
  "             ▄                ",
  "█▀▀▀ █▀▀█ █▀▀█ █▀▀█ █___█ ▀▀▀█",
  "█___ █__█ █__█ █^^^ ▀▄_▄▀ █▀▀▀",
  "▀▀▀▀ ▀▀▀▀ ▀▀▀▀ ▀▀▀▀ _▀▄▀_ ▀▀▀▀",
]

/** La transformation de la CLI, appliquée telle quelle : c'est elle qui fait le dessin. */
const plain = (row: string) => row.replaceAll("_", " ").replaceAll("^", "▀").replaceAll("~", " ")

export const wordmark: string[] = LEFT.map((row, index) => `${plain(row)} ${plain(RIGHT[index] ?? "")}`)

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
      <pre class="brand-wordmark" role="img" aria-label="opencodev2">
        {wordmark.join("\n")}
      </pre>
    </>
  )
}
