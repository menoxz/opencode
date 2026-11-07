import { Mark } from "../ui/mark"

/**
 * `Brand` — la marque opencodev2 dans le rail.
 *
 * **La marque** : le « O » carré, importé de `ui/mark` — il est partagé avec l'écran de chargement du
 * fil, et un écran n'a pas le droit d'importer la coque : le dessin vit donc dans la couche commune.
 *
 * **Le mot** : `public/brand/opencode.svg`, généré depuis
 * `packages/ui/src/v2/components/wordmark-v2.tsx` — le seul wordmark du dépôt qui porte le « v2 ».
 *
 * Ce SVG est une **version simplifiée**, et c'est le point : le composant d'origine n'a qu'un seul
 * calque, à `opacity: 0.16`, chaque tracé à `opacity: 0.7`, derrière un filtre d'ombre et un masque
 * en dégradé — soit 0,11 d'opacité réelle. C'est un motif de fond décoratif, pas un logo : à hauteur
 * de rail il ne se lit pas. Le fichier généré retire ces trois atténuations et fixe la couleur.
 *
 * **Un seul nom accessible** : relevé le 2026-11-03 dans l'arbre d'accessibilité, la marque et le
 * logotype annonçaient tous les deux « opencode » — un lecteur d'écran disait « opencode, opencode ».
 * Le dessin est donc **décoratif** (`aria-hidden`), et le mot porte le nom : c'est lui qu'on lit.
 */
export function Brand(props: { size?: number }) {
  return (
    <>
      <Mark size={props.size ?? 20} />
      <img class="brand-wordmark" src="/brand/opencode.svg" alt="opencode" width="101" height="18" />
    </>
  )
}
