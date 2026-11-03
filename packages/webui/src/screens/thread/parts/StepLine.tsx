import { Show } from "solid-js"
import type { StepView } from "../../../domain/thread"
import { formatDuration } from "../../../domain/thread"
import { Icon } from "../../../ui/icons"
import { streamCopy, toolIcon } from "../model"

/**
 * `StepLine` — une étape d'exécution du harnais : ce qui a été demandé, ce qui a été rendu, et l'état.
 *
 * **Entrée et sortie sont deux blocs distincts**, et c'est la correction du 2026-11-03 : un seul champ
 * `detail` rendait un `bash` et un `edit` interchangeables, et l'argument — ce qu'on a demandé — était
 * invisible. Un utilisateur qui vérifie un agent lit d'abord l'entrée (« a-t-il lu le bon fichier ? »),
 * puis la sortie (« qu'a-t-il obtenu ? »).
 *
 * Trois exigences, et rien de décoratif :
 *  - **l'état est porté par un signe**, pas par une couleur : quatre états, un signe chacun (`queued`,
 *    `running`, `done`, `failed`), parce que l'accent chromatique est réservé à l'erreur (ADR-013) ;
 *  - **la durée est dite** — un outil de 40 s et un outil de 40 ms ne se lisent pas pareil ;
 *  - **le détail est replié** : la sortie d'un `bash` fait quarante lignes, elle est là derrière un
 *    clic, jamais au repos. La ligne tient une hauteur de rangée.
 *
 * La rotation de l'anneau est **liée à un état qui finit** : elle tourne tant que `running` dure
 * (ADR-013 §1).
 */
export function StepLine(props: { step: StepView }) {
  const copy = streamCopy()

  return (
    <details class="step" classList={{ [`is-${props.step.state}`]: true }}>
      <summary class="step-head">
        <span class="step-mark" aria-hidden="true" />
        <Icon name={toolIcon(props.step.tool)} size={16} />
        <span class="step-tool">{props.step.tool}</span>
        <span class="step-title">{props.step.title}</span>
        <span class="step-state">{copy.stepState[props.step.state]}</span>
        <Show when={props.step.elapsedMs !== undefined}>
          <span class="step-time">{formatDuration(props.step.elapsedMs)}</span>
        </Show>
      </summary>

      <div class="step-blocks">
        <Show when={props.step.input}>
          <div class="step-block is-input">
            <span class="step-block-label">{copy.input}</span>
            <pre class="step-block-body">{props.step.input}</pre>
          </div>
        </Show>
        <Show when={props.step.output}>
          <div class="step-block is-output" classList={{ "is-failed": props.step.state === "failed" }}>
            <span class="step-block-label">{copy.output}</span>
            <pre class="step-block-body">{props.step.output}</pre>
          </div>
        </Show>
      </div>
    </details>
  )
}
