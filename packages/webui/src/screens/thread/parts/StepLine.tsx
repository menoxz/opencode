import { Show } from "solid-js"
import type { StepView } from "../../../domain/thread"
import { formatDuration } from "../../../domain/thread"
import { Icon } from "../../../ui/icons"
import { streamCopy } from "../model"
import { stepDiff } from "../step-diff"
import {
  stepFailure,
  stepMetric,
  stepObject,
  stepOutput,
  toolFamily,
  toolVerb,
} from "../step-identity"

/**
 * `StepLine` — une étape d'exécution du harnais : ce qui a été demandé, ce qui a été rendu, et l'état.
 *
 * La ligne applique `docs/web-ui/IDENTITE-SORTIES-OUTILS.md`. Trois niveaux, et c'est ce qui distingue
 * un domaine d'un autre :
 *  - **primaire, au repos** : `[icône de famille] [verbe] [objet] [métrique du domaine] [état] [durée]`.
 *    La métrique vient des compteurs réels du serveur (`stepMetric`) — `100 files` pour un `glob`,
 *    `created` pour un `write`, `4 actions · 2 failed` pour un lot. Un domaine sans compteur vérifiable
 *    n'en reçoit pas : `read` n'affiche rien, parce que le serveur ne dit pas combien il a chargé ;
 *  - **secondaire, au dépliage** : l'entrée (avec le nom technique de l'outil, pour le diagnostic) puis
 *    la sortie, chacune dans son bloc ;
 *  - **échec, toujours visible** : la première ligne du message, en ligne, sans déplier — c'est la
 *    donnée qu'on recopie dans une recherche (règle 4 des fiches). Une sortie vide se dit
 *    (« runs nothing ») plutôt que de laisser une ligne muette (règle 5).
 *
 * L'état est porté par le **mot** (`queued`, `running`, `done`, `failed`), jamais par une couleur :
 * l'accent chromatique est réservé à l'erreur (ADR-013 §1). Le détail reste replié au repos — la sortie
 * d'un `bash` fait quarante lignes, elle est derrière un clic, et la ligne tient une hauteur de rangée.
 */
export function StepLine(props: { step: StepView }) {
  const copy = streamCopy()
  const output = () => stepOutput(props.step)
  const failure = () => stepFailure(props.step)
  const metric = () => stepMetric(props.step)
  const diff = () => stepDiff(props.step)

  return (
    <details class="step" classList={{ [`is-${props.step.state}`]: true }}>
      <summary class="step-head">
        <Icon name={toolFamily(props.step.tool)} size={16} />
        <span class="step-verb">{toolVerb(props.step.tool)}</span>
        <Show when={stepObject(props.step)}>
          <span class="step-title">{stepObject(props.step)}</span>
        </Show>
        <Show when={metric()}>
          <span class="step-metric">{metric()}</span>
        </Show>
        {/* L'ampleur de l'écriture, en fin de ligne (demande du 2026-11-08) : `+30` vert, `−6` rouge.
            Un seul des deux s'affiche quand l'autre vaut zéro — `−0` n'est pas une information. */}
        <Show when={diff()}>
          {(value) => (
            <span class="step-diff">
              <Show when={value().added > 0}>
                <span class="step-diff-add">+{value().added}</span>
              </Show>
              <Show when={value().removed > 0}>
                <span class="step-diff-del">−{value().removed}</span>
              </Show>
            </span>
          )}
        </Show>
        <Show when={failure()}>
          <span class="step-failure">{failure()}</span>
        </Show>
        <span class="step-state">{copy.stepState[props.step.state]}</span>
        <Show when={props.step.elapsedMs !== undefined}>
          <span class="step-time">{formatDuration(props.step.elapsedMs)}</span>
        </Show>
      </summary>

      <div class="step-blocks">
        <Show when={props.step.input}>
          <div class="step-block is-input">
            <span class="step-block-label">
              {copy.input} · {props.step.tool}
            </span>
            <pre class="step-block-body">{props.step.input}</pre>
          </div>
        </Show>
        <Show when={output()}>
          <div class="step-block is-output" classList={{ "is-failed": props.step.state === "failed" }}>
            <span class="step-block-label">{copy.output}</span>
            <pre class="step-block-body" classList={{ "is-empty": output()?.empty }}>
              {output()?.text}
            </pre>
          </div>
        </Show>
      </div>
    </details>
  )
}
