import { Show, createEffect, createMemo, createSignal } from "solid-js"
import { splitStable } from "../../../domain/stream-text"
import type { ReasoningBlock } from "../../../domain/thread"
import { formatDuration } from "../../../domain/thread"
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
 * **Ouvert et animé pendant l'appel** (demande du 2026-11-08). Le bloc s'ouvre de lui-même tant que le
 * modèle réfléchit — sinon son texte, qui arrive en direct, restait caché derrière un clic — et se
 * referme quand l'appel se termine. Un arc tourne dans l'en-tête à côté du mot `thinking`, et **fermer
 * à la main tient** : l'utilisateur ne se bat pas contre un `setOpen(true)` rejoué à chaque delta.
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

  const [open, setOpen] = createSignal(props.block.streaming)
  let closedByUser = false
  createEffect<boolean>((was) => {
    const now = running()
    if (now) {
      if (!closedByUser) setOpen(true)
      return now
    }
    if (was) setOpen(false)
    return now
  }, running())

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
      onToggle={(event) => {
        const opened = event.currentTarget.open
        setOpen(opened)
        closedByUser = !opened
      }}
    >
      <summary class="turn-reasoning-head">
        {/* `brain` et non `plus` : le raisonnement est le **travail du modèle**, pas un contenu
            supplémentaire. Le pictogramme du cerveau le distingue d'un appel d'outil. */}
        <Icon name="brain" size={16} />
        <Show when={running()}>
          <span class="turn-trace-live" aria-hidden="true" />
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
