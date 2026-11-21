import { Show, createMemo, createSignal } from "solid-js"
import type { ReasoningBlock } from "../../../domain/thread"
import { formatDuration } from "../../../domain/thread"
import { GlyphSpinner } from "../../../ui/glyph-spinner"
import { Icon } from "../../../ui/icons"
import { Markdown } from "../../../ui/Markdown"
import { Tooltip } from "../../../ui/Tooltip"
import { auditId, auditLabel } from "../audit-id"
import { liveKey } from "../liveness"
import { streamCopy } from "../model"
import { createStreamingText } from "../streaming-text"

/**
 * `ReasoningLine` — **un** appel au modèle, présenté comme un repère d'exécution.
 *
 * **Ce que cette ligne est.** Elle représente un appel, pas le raisonnement d'un message entier : le
 * message reste l'unité de conversation, le raisonnement est sa granularité réelle, et l'ordre du
 * serveur est conservé (réfléchir → agir → relire → réfléchir).
 *
 * **Fermé par défaut, animé pendant l'appel** (demande du 2026-11-08). Le bloc ne s'ouvre pas de
 * lui-même quand le texte arrive : ouvrir d'office poussait la réponse vers le bas à chaque appel, et un
 * raisonnement de plusieurs milliers de caractères prenait l'écran sans qu'on l'ait demandé. Ce qui
 * reste : l'arc qui tourne dans l'en-tête et le mot `Thinking` — l'état se lit sans déplier. Ouvre qui
 * veut, d'un clic, et cet état lui appartient. Le mot passe au passé (`Thought`) quand l'appel est fini
 * (D-0009) : un seul endroit, un seul mot, et il change de temps avec l'état.
 *
 * Le texte est écrit **au fil de l'eau** : le préfixe terminé passe en Markdown, la queue en cours est
 * rendue en texte brut. Un mot de plus s'affiche donc au delta suivant, sans attendre la fin du
 * paragraphe.
 *
 * Au repos, le texte n'est **pas** monté : 3 079 raisonnements de plusieurs milliers de caractères
 * feraient payer ce que personne ne relit.
 *
 * **Identifiants d'audit** (`AC-10`a, ADR-017 §H L1) : `data-message` et `data-part` sur l'élément de
 * ligne, repris dans l'infobulle. Pas de `data-call` — un raisonnement n'est pas un appel d'outil.
 */
export function ReasoningLine(props: {
  block: ReasoningBlock
  /** La clé du seul indicateur vivant de la session — voir `StepLine.liveId`, même contrat. */
  liveId?: string
  /** Le bloc apparaît pour la **première** fois dans le fil — voir `Turn.freshnessContext`. */
  fresh?: boolean
}) {
  const copy = streamCopy()
  /** Mémo de **booléen** : l'effet ne doit se déclencher que sur la transition, pas à chaque delta. */
  const running = createMemo(() => props.block.streaming)
  /**
   * Un raisonnement en cours n'anime que s'il est **l'indicateur de la session** (ADR-017 §H L7) :
   * l'étape d'outil qui suit ouvre le sien, et deux glyphes à 80 ms pour un seul travail se lisaient
   * comme deux activités. Non élu, le bloc garde son pictogramme et son mot `processing` — l'état reste
   * dit, l'animation reste unique.
   */
  const spinner = () => {
    if (!running()) return false
    if (props.liveId === undefined) return true
    return props.liveId === liveKey({ kind: "reasoning", id: props.block.id })
  }

  const [open, setOpen] = createSignal(false)

  /** Les identifiants stables, ou rien : une partie non rattachable n'invente pas d'attribut. */
  const audit = () => auditId(props.block)

  /**
   * Le raisonnement suit la **même** voie de rendu que le texte : tout en Markdown, cadence bornée.
   * Il avait le même défaut (préfixe rendu, queue brute) et clignotait de la même façon.
   */
  const body = createStreamingText(
    () => props.block.text,
    () => props.block.streaming,
  )

  const line = () => (
    <details
      class="turn-reasoning"
      classList={{ "is-running": running(), "is-fresh": props.fresh === true }}
      data-message={audit()?.messageID}
      data-part={audit()?.partID}
      open={open()}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary class="turn-reasoning-head">
        {/* Une seule chose à la fois au début de la ligne (demande du 2026-11-08) : pendant le stream,
            le repère d'activité **remplace** le pictogramme, il ne s'y ajoute pas. Deux marques côte à
            côte se lisaient comme un doublon ; les étincelles reviennent quand le raisonnement est
            terminé, et elles disent alors que le modèle a réfléchi (D-0012) plutôt que de dessiner un
            organe. */}
        <Show when={spinner()} fallback={<Icon name="sparkles" size={16} />}>
          <GlyphSpinner class="turn-trace-live" />
        </Show>
        <span class="turn-reasoning-label">{running() ? copy.reasoningLabel : copy.reasoningThought}</span>
        <Show when={props.block.ms !== undefined}>
          <span class="turn-reasoning-time">{formatDuration(props.block.ms as number)}</span>
        </Show>
        <span class="turn-reasoning-size">{copy.reasoningSize(props.block.text.length)}</span>
      </summary>
      <Show when={open()}>
        <div class="turn-reasoning-body">
          <Markdown text={body()} />
        </div>
      </Show>
    </details>
  )

  /** Même raison que `StepLine` : l'infobulle enveloppe la ligne, le `summary` reste enfant du pli. */
  return (
    <Show when={audit()} fallback={line()}>
      {(id) => <Tooltip label={auditLabel(id())}>{line()}</Tooltip>}
    </Show>
  )
}
