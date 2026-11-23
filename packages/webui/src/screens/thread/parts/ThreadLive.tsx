import { Show } from "solid-js"
import type { ChatStatus } from "../../../domain/stream"
import { formatDuration } from "../../../domain/thread"
import { GlyphSpinner } from "../../../ui/glyph-spinner"
import { Tooltip } from "../../../ui/Tooltip"
import { streamCopy } from "../model"

/**
 * `ThreadLive` — la ligne qui nomme l'état du travail, **entre le fil et le compositeur** (D-0012).
 *
 * **Pourquoi elle a quitté l'en-tête.** L'en-tête est devenu une barre de navigation : y garder
 * « Working… » mêlait une commande et un état sur la même ligne, et le mot apparaissait loin du fil
 * qu'il décrit. Ici il est à la frontière : ce qui vient de se passer au-dessus, ce qu'on peut écrire
 * en dessous.
 *
 * **Un mot ne suffisait pas (D-0014).** Une ligne de texte immobile se lisait comme une légende, pas
 * comme un travail en cours. Le glyphe braille du TUI la précède donc, et il est **hors de l'annonce** :
 * son wrapper est `aria-hidden`, le conteneur `role="status"` reste le seul à parler — sinon le même
 * état serait annoncé deux fois.
 *
 * **Le conteneur est permanent, seul le texte change.** Une ligne qui apparaît et disparaît déplace le
 * compositeur sous le curseur ; la hauteur est donc réservée au repos, et `role="status"` +
 * `aria-live="polite"` font annoncer le changement sans voler le focus.
 *
 * La source reste celle de `Thread` : `working` couvre un envoi parti avant tout statut serveur, et
 * `retry` est plus précis que « ça travaille » — il passe donc en premier.
 */
export function ThreadLive(props: {
  live: { status: ChatStatus; working: boolean; retry?: string; since?: number; now?: number }
}) {
  const copy = streamCopy()

  /**
   * `Working…` sous la seconde, puis la durée écoulée (D-0032). Le formateur est celui de
   * `domain/thread` : en inventer un second écrirait la même durée de deux façons. Sans `since`, la
   * ligne reste au mot seul — elle n'a rien à dater.
   */
  const label = () => {
    const { since, now } = props.live
    if (since === undefined || now === undefined || now - since < 1000) return copy.working
    return copy.workingFor(formatDuration(now - since))
  }

  return (
    <div class="thread-live" role="status" aria-live="polite">
      <Show
        when={props.live.status === "retry"}
        fallback={
          <Show when={props.live.working}>
            <span class="thread-live-spin" aria-hidden="true">
              <GlyphSpinner />
            </span>
            <span class="thread-live-text">{label()}</span>
          </Show>
        }
      >
        <span class="thread-live-spin" aria-hidden="true">
          <GlyphSpinner />
        </span>
        <Tooltip label={props.live.retry ?? ""} side="bottom">
          <span class="thread-live-text">{copy.retrying}</span>
        </Tooltip>
      </Show>
    </div>
  )
}
