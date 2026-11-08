import { For, Show, createMemo } from "solid-js"
import { splitStable } from "../../../domain/stream-text"
import { Markdown } from "../../../ui/Markdown"

/**
 * `TurnText` — le corps textuel d'un message : ce que l'utilisateur a écrit, ce que le modèle a répondu.
 *
 * Il ne rend **ni** le rôle, **ni** les étapes, **ni** le raisonnement : ceux-là appartiennent à `Turn`,
 * `StepLine` et au bloc replié. Un composant qui rendrait tout ne pourrait plus être testé seul.
 *
 * Le texte passe par `ui/Markdown` : nœuds Solid, **jamais `innerHTML`**. Un `<img onerror=…>` tapé dans
 * le champ s'affiche comme du texte. Conséquence directe : un bloc de code, une liste ou du gras ne
 * sortent plus en caractères bruts.
 *
 * **Trois rendus, selon l'état** (demande du 2026-11-08 : « chaque ligne doit être streamée ») :
 *
 *  - **message fini** : un seul `Markdown` sur le texte entier. Le rendu peut être coûteux, il n'a lieu
 *    qu'une fois ;
 *  - **message en cours** : le préfixe terminé (`splitStable`) passe en `Markdown` — il ne change plus,
 *    donc il n'est pas re-parsé — et la **queue** est rendue en texte brut `pre-wrap`. C'est ce qui rend
 *    l'écriture ligne par ligne : un mot de plus s'affiche au delta suivant, sans attendre qu'un
 *    paragraphe soit complet ni qu'un re-parse ait lieu. Markdown reprend la main dès que la ligne est
 *    terminée, en passant dans le préfixe ;
 *  - **message utilisateur** : même chemin que le message fini — son texte ne bouge jamais.
 *
 * `data-role` porte la variante au lieu de la seule classe : la feuille peut cibler
 * `.turn-text[data-role]` sans dépendre de l'ordre des classes, et un test peut lire le rôle sans CSS.
 */
export function TurnText(props: { text: string; role: "user" | "assistant"; streaming?: boolean }) {
  const cut = createMemo(() =>
    props.streaming ? splitStable(props.text) : { stable: props.text, tail: "" },
  )
  // Deux mémos **de chaîne** : leur égalité par défaut (`===`) arrête la propagation tant que la
  // frontière de paragraphe n'a pas bougé. Un seul mémo d'objet relancerait le rendu à chaque token.
  const stable = createMemo(() => cut().stable)
  const tail = createMemo(() => cut().tail)
  /**
   * Les mots de la queue, **indexés** (demande du 2026-11-08 : « les textes bruts doivent être streamés
   * mot par mot avec un effet d'opacité 0 à 1 »).
   *
   * Le découpage garde les séparateurs (`split` sur un groupe capturant), donc les espaces et les sauts
   * de ligne restent intacts et `pre-wrap` continue de faire son travail. La liste est indexée par
   * **position** et non par valeur : deux mots identiques (« le le ») ne peuvent pas se confondre, et
   * surtout un mot déjà affiché garde son nœud — donc son fondu ne se rejoue pas à chaque delta. Un
   * nouveau mot crée un nouveau nœud, et lui seul apparaît en fondu.
   */
  const tokens = createMemo(() => tail().split(/(\s+)/).filter((token) => token.length > 0))
  const tokenKeys = createMemo(() => tokens().map((_, index) => index))

  return (
    <div class="turn-text" data-role={props.role}>
      <Show when={stable().length > 0}>
        <Markdown text={stable()} />
      </Show>
      <Show when={tail().length > 0}>
        <p class="turn-text-tail">
          <For each={tokenKeys()}>
            {(index) => (
              <Show
                when={tokens()[index].trim().length > 0}
                fallback={<>{tokens()[index]}</>}
              >
                <span class="word">{tokens()[index]}</span>
              </Show>
            )}
          </For>
        </p>
      </Show>
    </div>
  )
}
