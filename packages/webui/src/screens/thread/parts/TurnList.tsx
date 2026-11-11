import { For, createMemo } from "solid-js"
import type { ThreadTurn } from "../../../domain/thread"
import { Turn } from "./Turn"

/**
 * La liste des tours, **indexée par identifiant** (2026-11-08).
 *
 * Pourquoi ce composant existe : `<For>` réconcilie par **valeur d'élément**. Comme la projection rend
 * un objet neuf pour le tour en cours à chaque delta, cette ligne était détruite et reconstruite à
 * chaque token — mesuré : 1 retrait et 1 ajout par événement, sur le tour en cours, pendant que 755
 * tours dormants survivaient. Visuellement, c'est le clignotement de la zone active : le texte, les
 * plis et les lignes d'outils repartaient de zéro.
 *
 * En itérant sur les **identifiants** (des chaînes, donc stables) et en lisant le tour par un accesseur,
 * `<For>` garde la ligne tant que l'identifiant existe, et le contenu se met à jour à l'intérieur du
 * même nœud. Un tour qui change de texte ne « renaît » plus : il grandit.
 *
 * L'accesseur est indispensable : passer `props.turns[i]` par valeur figerait le contenu au premier
 * rendu. `byId()` est un mémo, donc la lecture est réactive sans recréer la ligne.
 */
export function TurnList(props: { turns: readonly ThreadTurn[]; now?: () => number; sessionRunning?: boolean }) {
  const ids = createMemo(() => props.turns.map((turn) => turn.id))
  const byId = createMemo(() => new Map(props.turns.map((turn) => [turn.id, turn] as const)))

  return (
    <For each={ids()}>
      {(id, index) => {
        // Le tour d'un identifiant affiché existe par construction : la liste des identifiants vient de
        // la même projection. Un identifiant orphelin (changement de session) disparaît avec la ligne.
        const turn = () => byId().get(id) as ThreadTurn
        // `last` : le seul tour qui puisse encore recevoir des étapes. Le pied de tour s'appuie dessus
        // pour ne pas s'afficher au milieu d'une session encore en cours.
        return (
          <Turn
            turn={turn}
            now={props.now}
            sessionRunning={props.sessionRunning}
            last={index() === props.turns.length - 1}
          />
        )
      }}
    </For>
  )
}
