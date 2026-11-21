import { Show } from "solid-js"
import { threadCopy } from "../model"
import { TurnFoot } from "./TurnFoot"
import { TurnText } from "./TurnText"

/**
 * `TurnUser` — le tour de l'utilisateur : la trace d'une demande **déjà envoyée**.
 *
 * Quatre décisions, chacune tirée de la nature de ce bloc :
 *
 * 1. **Il est en lecture.** Un prompt est immuable : le réécrire falsifie l'historique. La seule action
 *    offerte est **copier** — pure, sans effet de bord, et c'est le geste qui vérifie « qu'est-ce que
 *    j'ai réellement demandé ». « Réessayer » et « éditer » changent la demande : ils appartiennent au
 *    fil, pas à ce bloc, qui n'a pas à connaître le transport.
 * 2. **La copie et l'heure sont en pied**, sous le texte. Une action posée à côté du libellé de rôle se
 *    lit comme une propriété du rôle ; en pied, elle se lit comme une propriété du message — et c'est
 *    bien lui qu'elle copie (demande du 2026-11-07).
 * 3. **L'heure est celle de l'envoi**, pas du rendu : `at` vient du serveur (`created`). À `0`, le
 *    serveur n'a rien dit — on n'affiche rien plutôt qu'une heure inventée.
 * 4. **Il ne s'aligne pas à droite.** Le fil est une colonne de lecture ; un bloc poussé à droite oblige
 *    l'œil à changer de marge à chaque tour. La distinction passe par le fond et le libellé, jamais par
 *    une couleur d'accent (ADR-013).
 */
export function TurnUser(props: {
  /**
   * L'identifiant du tour — il porte `data-turn-id` comme un tour d'assistant (D-0011).
   *
   * La fenêtre mesure les hauteurs par cet attribut : sans lui, tous les prompts valaient l'estimation
   * de repli, et la fenêtre calculée sur des hauteurs fausses envoyait le collage au fond d'un espaceur.
   */
  id: string
  text: string
  at: number
  /** Ce prompt est derrière la frontière de reprise : il est **marqué**, jamais retiré du fil. */
  reverted?: boolean
  /**
   * Le prompt apparaît pour la **première** fois dans le fil — voir `Turn.freshnessContext`.
   *
   * Sans lui, le fondu d'entrée (`.turn.is-fresh`) ne se jouait plus sur un prompt envoyé : la branche
   * utilisateur de `Turn` était la seule à ne pas consommer la fraîcheur (`D-0009`, M3).
   */
  fresh?: boolean
}) {
  return (
    <article
      class="turn is-user"
      data-role="user"
      data-turn-id={props.id}
      classList={{ "is-reverted": props.reverted === true, "is-fresh": props.fresh === true }}
    >
      {/* Le mot, pas seulement un ton : une couleur seule ne dit pas ce qui s'est passé. */}
      <Show when={props.reverted === true}>
        <p class="turn-reverted">Reverted</p>
      </Show>

      <TurnText text={props.text} role="user" />

      {/* Le pied est **le même** que celui d'un tour d'assistant (`TurnFoot`) : une seule définition de
          la copie, du débit et de l'heure, sinon les deux pieds divergent au premier changement. Un
          prompt n'a pas de débit — il n'est simplement pas affiché, faute de jetons produits. */}
      <TurnFoot text={props.text} label={threadCopy().copyPrompt} at={props.at} />
    </article>
  )
}
