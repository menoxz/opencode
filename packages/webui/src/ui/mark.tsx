/**
 * `Mark` — la marque opencode, le « O » carré, sans le mot.
 *
 * **Pourquoi ici et pas dans la coque.** Le même dessin sert deux endroits qui n'ont pas le droit de se
 * parler : le rail (`shell/Brand`) et l'écran de chargement du fil (`screens/thread`). Un fichier de
 * `screens/` ou de `ui/` n'importe jamais la coque (`structure.test.ts`), et recopier les deux tracés
 * ferait diverger le logo au premier changement d'identité. Il vit donc dans la seule couche que la
 * coque et les écrans importent tous les deux.
 *
 * **Le dessin** : les deux tracés de `packages/identity/mark.svg`, aux coordonnées d'origine. Le tracé
 * intérieur (`#5A5858`) est la partie éteinte du O ; le contour prend `currentColor`, donc l'appelant
 * choisit la couleur par le CSS et jamais par une prop.
 *
 * **Décoratif** : `aria-hidden` fixe. Un nom accessible se pose une fois par surface — le mot dans le
 * rail, la note de chargement dans le fil — jamais deux fois sur le même dessin.
 */
export function Mark(props: { size?: number }) {
  const size = () => props.size ?? 20

  return (
    <svg
      class="ui-mark"
      width={size()}
      height={size()}
      viewBox="0 0 512 512"
      fill="none"
      aria-hidden="true"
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
