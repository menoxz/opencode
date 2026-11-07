import { Markdown } from "../../../ui/Markdown"

/**
 * `TurnText` — le corps textuel d'un message : ce que l'utilisateur a écrit, ce que le modèle a répondu.
 *
 * Il ne rend **ni** le rôle, **ni** les étapes, **ni** le raisonnement : ceux-là appartiennent à `Turn`,
 * `StepLine` et au bloc replié. Un composant qui rendrait tout ne pourrait plus être testé seul, et le
 * défaut de densité d'un tour viendrait d'un seul endroit indébrouillable.
 *
 * Le texte passe par `ui/Markdown` : nœuds Solid, **jamais `innerHTML`**. Un `<img onerror=…>` tapé dans
 * le champ s'affiche comme du texte — c'est la seule façon acceptable de rendre du Markdown saisi par
 * l'utilisateur. Conséquence directe : un bloc de code, une liste ou du gras ne sortent plus en
 * caractères bruts comme avant le 2026-11-07.
 *
 * `data-role` porte la variante au lieu de la seule classe : la feuille peut cibler `.turn-text[data-role]`
 * sans dépendre de l'ordre des classes posées par le parent, et un test peut lire le rôle sans CSS.
 */
export function TurnText(props: { text: string; role: "user" | "assistant" }) {
  return (
    <div class="turn-text" data-role={props.role}>
      <Markdown text={props.text} />
    </div>
  )
}
