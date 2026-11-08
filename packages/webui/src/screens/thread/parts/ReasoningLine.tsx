import { Show, createMemo, createSignal } from "solid-js"
import { splitStable } from "../../../domain/stream-text"
import type { ReasoningBlock } from "../../../domain/thread"
import { formatDuration } from "../../../domain/thread"
import { GlyphSpinner } from "../../../ui/glyph-spinner"
import { Icon } from "../../../ui/icons"
import { Markdown } from "../../../ui/Markdown"
import { streamCopy } from "../model"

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
 * reste : l'arc qui tourne dans l'en-tête et le mot `thinking` — l'état se lit sans déplier. Ouvre qui
 * veut, d'un clic, et cet état lui appartient.
 *
 * Le texte est écrit **au fil de l'eau** : le préfixe terminé passe en Markdown, la queue en cours est
 * rendue en texte brut. Un mot de plus s'affiche donc au delta suivant, sans attendre la fin du
 * paragraphe.
 *
 * Au repos, le texte n'est **pas** monté : 3 079 raisonnements de plusieurs milliers de caractères
 * feraient payer ce que personne ne relit.
 */
export function ReasoningLine(props: { block: ReasoningBlock }) {
  const copy = streamCopy()
  /** Mémo de **booléen** : l'effet ne doit se déclencher que sur la transition, pas à chaque delta. */
  const running = createMemo(() => props.block.streaming)

  const [open, setOpen] = createSignal(false)

  const cut = createMemo(() =>
    running() ? splitStable(props.block.text) : { stable: props.block.text, tail: "" },
  )
  const stable = createMemo(() => cut().stable)
  const tail = createMemo(() => cut().tail)

  return (
    <details
      class="turn-reasoning"
      classList={{ "is-running": running() }}
      open={open()}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary class="turn-reasoning-head">
        {/* Une seule chose à la fois au début de la ligne (demande du 2026-11-08) : pendant le stream,
            le repère d'activité **remplace** le pictogramme du cerveau, il ne s'y ajoute pas. Deux
            marques côte à côte se lisaient comme un doublon ; le cerveau revient quand le raisonnement
            est terminé, et il dit alors ce que la ligne *est* plutôt que ce qu'elle fait. */}
        <Show when={running()} fallback={<Icon name="brain" size={16} />}>
          <GlyphSpinner class="turn-trace-live" />
        </Show>
        <span class="turn-reasoning-label">{copy.reasoningLabel}</span>
        <span class="turn-reasoning-state">
          {running() ? copy.reasoningThinking : copy.reasoningThought}
        </span>
        <Show when={props.block.ms !== undefined}>
          <span class="turn-reasoning-time">{formatDuration(props.block.ms as number)}</span>
        </Show>
        <span class="turn-reasoning-size">{copy.reasoningSize(props.block.text.length)}</span>
      </summary>
      <Show when={open()}>
        <div class="turn-reasoning-body">
          <Show when={stable().length > 0}>
            <Markdown text={stable()} />
          </Show>
          <Show when={tail().length > 0}>
            <p class="turn-reasoning-tail">{tail()}</p>
          </Show>
        </div>
      </Show>
    </details>
  )
}
