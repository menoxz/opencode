import { Show, createMemo, createSignal } from "solid-js"
import type { ReasoningBlock } from "../../../domain/thread"
import { formatDuration } from "../../../domain/thread"
import { Icon } from "../../../ui/icons"
import { GlyphSpinner } from "../../../ui/glyph-spinner"
import { Markdown } from "../../../ui/Markdown"
import { Tooltip } from "../../../ui/Tooltip"
import { auditId, auditLabel } from "../audit-id"
import { streamCopy } from "../model"
import { createStreamingText } from "../streaming-text"

/**
 * `ReasoningLine` — **un** appel au modèle, présenté comme un repère d'exécution.
 *
 * **Ce que cette ligne est.** Elle représente un appel, pas le raisonnement d'un message entier : le
 * message reste l'unité de conversation, le raisonnement est sa granularité réelle, et l'ordre du
 * serveur est conservé (réfléchir → agir → relire → réfléchir).
 *
 * **Fermé par défaut, état dit pendant l'appel** (demande du 2026-11-08). Le bloc ne s'ouvre pas de
 * lui-même quand le texte arrive : ouvrir d'office poussait la réponse vers le bas à chaque appel, et un
 * raisonnement de plusieurs milliers de caractères prenait l'écran sans qu'on l'ait demandé. Ce qui
 * reste : les étincelles dans l'en-tête et le mot `Thinking` — l'état se lit sans déplier. Ouvre qui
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
  /**
   * Conservé dans le contrat d'appel (`TraceList` le passe) mais **plus lu** : la ligne ne s'élit plus
   * comme indicateur vivant (D-0012), et depuis D-0015 c'est `streaming` seul qui décide du spinner —
   * un raisonnement ouvert anime sa propre ligne, quelle que soit la vivacité de la session.
   */
  liveId?: string
  /** Le bloc apparaît pour la **première** fois dans le fil — voir `Turn.freshnessContext`. */
  fresh?: boolean
  /**
   * La session a été interrompue **sur ce tour** (D-0017) : un appel encore ouvert cesse de streamer et
   * dit `Stopped`. Les étincelles restent — elles disent ce que la ligne est, pas qu'elle travaille.
   */
  interrupted?: boolean
}) {
  const copy = streamCopy()
  /** Mémo de **booléen** : l'effet ne doit se déclencher que sur la transition, pas à chaque delta. */
  const running = createMemo(() => props.block.streaming && !props.interrupted)
  /** Coupé en pleine écriture : l'appel n'est ni fini ni en cours. */
  const interruptedNow = () => props.interrupted === true && props.block.streaming === true

  const [open, setOpen] = createSignal(false)

  /** Les identifiants stables, ou rien : une partie non rattachable n'invente pas d'attribut. */
  const audit = () => auditId(props.block)

  /**
   * Le raisonnement suit la **même** voie de rendu que le texte : tout en Markdown, cadence bornée.
   * Il avait le même défaut (préfixe rendu, queue brute) et clignotait de la même façon.
   */
  const body = createStreamingText(
    () => props.block.text,
    running,
  )

  const line = () => (
    <details
      class="turn-reasoning"
      classList={{ "is-running": running(), "is-interrupted": interruptedNow(), "is-fresh": props.fresh === true }}
      data-message={audit()?.messageID}
      data-part={audit()?.partID}
      open={open()}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary class="turn-reasoning-head">
        {/* Les étincelles **restent** pendant l'appel (D-0012, mesuré : le spinner les remplaçait et
            elles n'apparaissaient qu'après le stream, si bien que la ligne changeait de dessin en cours
            de route). Le pictogramme dit ce que la ligne **est** ; l'état, lui, est porté par le mot
            `Thinking` / `Thought` et par `.is-running`.
            D-0015 : le spinner **s'ajoute** au lieu de remplacer. Tant que le texte streame, la ligne
            porte l'animation du TUI (le même glyphe braille que partout ailleurs) ; à la fin de l'appel
            elle retombe sur les seules étincelles et le mot `Thought`. Le wrapper `aria-hidden` laisse
            l'annonce au seul `role="status"` du spinner, et le mot reste le texte lisible. */}
        <Icon name="sparkles" size={16} />
        <span class="turn-reasoning-label">{running() ? copy.reasoningLabel : interruptedNow() ? copy.stopped : copy.reasoningThought}</span>
        <Show when={running()}>
          <span aria-hidden="true">
            <GlyphSpinner class="turn-reasoning-spin" />
          </span>
        </Show>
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
