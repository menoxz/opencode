import { Show } from "solid-js"
import type { ThreadTurn } from "../../../domain/thread"
import { formatDuration } from "../../../domain/thread"
import { Icon } from "../../../ui/icons"
import { streamCopy } from "../model"

/**
 * `ReasoningLine` — le brouillon du modèle, présenté comme **un repère d'exécution**, au même titre
 * qu'une étape d'outil.
 *
 * Avant, c'était un `<details>` nu : un filet, « Reasoning · N characters », aucun style — mesuré le
 * 2026-11-07, aucune règle `.reasoning` n'existait dans le CSS. Le raisonnement marque pourtant le
 * début de chaque appel d'outil : le rendre invisible revenait à cacher le moment où l'agent décide.
 *
 * Quatre choses, et elles répondent à la demande :
 *  - **une icône propre** (`brain`), distincte des familles d'outils — on ne confond pas « il réfléchit »
 *    avec « il exécute » ;
 *  - **un état** : `thinking` tant que le bloc n'a pas de borne de fin, `thought` ensuite. La distinction
 *    est réelle, pas décorative : elle vient de `part.time.end`, que le serveur envoie (mesuré) ;
 *  - **une durée**, cumulée sur les blocs du tour — la seule mesure qui dise combien de temps l'agent a
 *    cherché avant d'agir ;
 *  - **une taille**, en caractères, pour savoir ce qu'on trouvera en dépliant.
 *
 * Le texte reste **replié** : il double la longueur du fil et ne sert qu'à vérifier une impasse. Ce qui
 * reste au repos, c'est la mesure ; ce qu'on déplie, c'est le contenu.
 */
export function ReasoningLine(props: { turn: ThreadTurn }) {
  const copy = streamCopy()
  const running = () => props.turn.reasoningStreaming === true

  return (
    <details class="turn-reasoning" classList={{ "is-running": running() }}>
      <summary class="turn-reasoning-head">
        <Icon name="brain" size={16} />
        <span class="turn-reasoning-label">{copy.reasoningLabel}</span>
        <span class="turn-reasoning-state">
          {running() ? copy.reasoningThinking : copy.reasoningThought}
        </span>
        <Show when={props.turn.reasoningMs !== undefined}>
          <span class="turn-reasoning-time">{formatDuration(props.turn.reasoningMs as number)}</span>
        </Show>
        <span class="turn-reasoning-size">{copy.reasoningSize(props.turn.reasoning.length)}</span>
      </summary>
      <p class="turn-reasoning-body">{props.turn.reasoning}</p>
    </details>
  )
}
