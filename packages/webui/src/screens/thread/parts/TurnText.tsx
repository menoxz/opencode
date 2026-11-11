import { Markdown } from "../../../ui/Markdown"
import { createStreamingText } from "../streaming-text"

/**
 * `TurnText` — le corps textuel d'un message : ce que l'utilisateur a écrit, ce que le modèle a répondu.
 *
 * Il ne rend **ni** le rôle, **ni** les étapes, **ni** le raisonnement : ceux-là appartiennent à `Turn`,
 * `StepLine` et au bloc replié. Un composant qui rendrait tout ne pourrait plus être testé seul.
 *
 * Le texte passe par `ui/Markdown` : nœuds Solid, **jamais `innerHTML`**. Un `<img onerror=…>` tapé dans
 * le champ s'affiche comme du texte.
 *
 * **Une seule voie de rendu**, pendant et après le stream (correctif du 2026-11-11 : « le texte est
 * tantôt rendu en markdown, tantôt non, ça produit un flicker »). La version précédente coupait le texte
 * au dernier `\n\n` — préfixe en Markdown, **queue en texte brut** — donc chaque paragraphe qui se
 * terminait faisait changer d'aspect des caractères déjà affichés : `**gras**` s'écrivait d'abord tel
 * quel, puis devenait gras. Le rendu est désormais le même du premier au dernier caractère ; seule la
 * **cadence** est bornée (`createStreamingText`, 80 ms) pour ne pas re-parser le Markdown à chaque
 * token.
 *
 * Le texte est passé **en propriété** à `ui/Markdown`, sans `<Show keyed>` : un `keyed` comparait les
 * textes par valeur et remontait le composant à chaque flush, donc le sous-arbre Markdown entier était
 * détruit puis reconstruit toutes les 80 ms — le clignotement signalé le 2026-11-11. `Markdown`
 * réconcilie désormais par position (voir son en-tête), donc seule la fin du texte est réécrite.
 *
 * `data-role` porte la variante au lieu de la seule classe : la feuille peut cibler
 * `.turn-text[data-role]` sans dépendre de l'ordre des classes, et un test peut lire le rôle sans CSS.
 */
export function TurnText(props: { text: string; role: "user" | "assistant"; streaming?: boolean }) {
  const text = createStreamingText(
    () => props.text,
    () => props.streaming,
  )

  return (
    <div class="turn-text" data-role={props.role}>
      <Markdown text={text()} />
    </div>
  )
}
