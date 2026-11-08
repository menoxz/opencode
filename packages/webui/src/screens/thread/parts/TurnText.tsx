import { Show, createMemo } from "solid-js"
import { splitStable } from "../../../domain/stream-text"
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
 * **Deux rendus, pas un** (2026-11-08). Pendant un stream, la chaîne change à chaque token et
 * `ui/Markdown` re-parse tout le texte à chaque fois — un coût en carré de la longueur. On coupe donc au
 * dernier paragraphe terminé (`splitStable`) : le préfixe ne change plus, donc son mémo ne se
 * réinvalide pas, et seule la queue — courte par construction — est re-parsée. Un texte figé (message
 * utilisateur, réponse finie) n'a qu'une seule partie utile : la découpe est sans effet sur lui.
 *
 * `data-role` porte la variante au lieu de la seule classe : la feuille peut cibler `.turn-text[data-role]`
 * sans dépendre de l'ordre des classes posées par le parent, et un test peut lire le rôle sans CSS.
 */
export function TurnText(props: { text: string; role: "user" | "assistant" }) {
  const cut = createMemo(() => splitStable(props.text))
  // Deux mémos **de chaîne** : leur égalité par défaut (`===`) est ce qui arrête la propagation vers
  // `Markdown` tant que la frontière de paragraphe n'a pas bougé. Un seul mémo d'objet relancerait le
  // rendu à chaque token, et la découpe ne servirait à rien.
  const stable = createMemo(() => cut().stable)
  const tail = createMemo(() => cut().tail)

  return (
    <div class="turn-text" data-role={props.role}>
      <Show when={stable().length > 0}>
        <Markdown text={stable()} />
      </Show>
      <Show when={tail().length > 0}>
        <Markdown text={tail()} />
      </Show>
    </div>
  )
}
