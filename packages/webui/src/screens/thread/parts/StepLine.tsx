import { Show } from "solid-js"
import type { StepView } from "../../../domain/thread"
import { formatDuration } from "../../../domain/thread"
import { streamCopy } from "../model"

/**
 * `StepLine` — une étape d'exécution du harnais, sur une ligne.
 *
 * C'est la pièce qui répond à « qu'est-ce qu'il fait, là ? ». Trois exigences :
 *
 * 1. **l'état se lit sans couleur** — un signe distinct par état (point creux, anneau, coche, croix),
 *    parce qu'un fil où tout est gris sauf l'erreur (ADR-013) ne peut pas coder l'état par la teinte ;
 * 2. **la durée est dite** — un outil qui a pris 40 s et un outil qui a pris 40 ms ne se lisent pas
 *    pareil, et c'est souvent ce qui explique le temps d'attente ;
 * 3. **le détail est replié** — la sortie d'un `bash` fait quarante lignes ; elle est là, derrière un
 *    clic, jamais au repos. La ligne tient en une hauteur de rangée.
 *
 * Le mouvement (l'anneau) est **lié à un état qui finit** : il tourne tant que `running` dure, et
 * rien d'autre ne bouge au repos (ADR-013 §1).
 */
export function StepLine(props: { step: StepView }) {
  const copy = streamCopy()

  return (
    <details class="step" classList={{ [`is-${props.step.state}`]: true }}>
      <summary class="step-head">
        <span class="step-mark" aria-hidden="true" />
        <span class="step-tool">{props.step.tool}</span>
        <span class="step-title">{props.step.title}</span>
        <span class="step-state">{copy.stepState[props.step.state]}</span>
        <Show when={props.step.elapsedMs !== undefined}>
          <span class="step-time">{formatDuration(props.step.elapsedMs)}</span>
        </Show>
      </summary>
      <Show when={props.step.detail}>
        <pre class="step-detail">{props.step.detail}</pre>
      </Show>
    </details>
  )
}
