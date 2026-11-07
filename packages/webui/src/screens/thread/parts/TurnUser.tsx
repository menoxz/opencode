import { Show, createSignal } from "solid-js"
import { Icon } from "../../../ui/icons"
import { threadCopy } from "../model"
import { TurnText } from "./TurnText"

/**
 * `TurnUser` — le tour de l'utilisateur : la trace d'une demande **déjà envoyée**.
 *
 * Quatre décisions, chacune tirée de la nature de ce bloc :
 *
 * 1. **Il est en lecture.** Un prompt est immuable : le réécrire falsifie l'historique. La seule action
 *    offerte est **copier** — pure, sans effet de bord, et c'est le geste qui vérifie « qu'est-ce que
 *    j'ai réellement demandé ». « Réessayer » et « éditer » changent la demande : ils appartiennent au
 *    fil, pas à ce bloc, qui n'a pas à connaître le transport.
 * 2. **La copie et l'heure sont en pied**, sous le texte. Une action posée à côté du libellé de rôle se
 *    lit comme une propriété du rôle ; en pied, elle se lit comme une propriété du message — et c'est
 *    bien lui qu'elle copie (demande du 2026-11-07).
 * 3. **L'heure est celle de l'envoi**, pas du rendu : `at` vient du serveur (`created`). À `0`, le
 *    serveur n'a rien dit — on n'affiche rien plutôt qu'une heure inventée.
 * 4. **Il ne s'aligne pas à droite.** Le fil est une colonne de lecture ; un bloc poussé à droite oblige
 *    l'œil à changer de marge à chaque tour. La distinction passe par le fond et le libellé, jamais par
 *    une couleur d'accent (ADR-013).
 */
export function TurnUser(props: { text: string; at: number }) {
  const copy = threadCopy()
  const [copied, setCopied] = createSignal(false)
  let timer: ReturnType<typeof setTimeout> | undefined

  /** `HH:MM` dans la locale de l'utilisateur. `at` est en millisecondes, comme `message.created`. */
  const hour = () => {
    if (!props.at || props.at <= 0) return undefined
    if (!Number.isFinite(props.at)) return undefined
    return new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" }).format(new Date(props.at))
  }

  /**
   * Copie **le texte exactement tel qu'il a été envoyé** — celui du tour, pas celui du rendu : le
   * Markdown affiché ajoute des nœuds, il ne doit rien ajouter au presse-papier.
   */
  const copyPrompt = () => {
    const write = navigator.clipboard?.writeText(props.text)
    if (!write) return
    void write
      .then(() => {
        setCopied(true)
        clearTimeout(timer)
        // Le retour s'efface seul : un « Copied » permanent finirait par mentir sur la dernière action.
        timer = setTimeout(() => setCopied(false), 1600)
      })
      .catch(() => setCopied(false))
  }

  return (
    <article class="turn is-user" data-role="user">
      <header class="turn-head">
        <span class="turn-role">{copy.you}</span>
      </header>

      <TurnText text={props.text} role="user" />

      <footer class="turn-foot">
        <Show when={hour()}>
          {(value) => (
            <time class="turn-time" datetime={new Date(props.at).toISOString()}>
              {value()}
            </time>
          )}
        </Show>
        <button class="turn-action" type="button" aria-label={copy.copyPrompt} onClick={copyPrompt}>
          <Icon name="copy" />
        </button>
        {/* `aria-live` : une copie silencieuse laisse douter qu'elle a eu lieu. */}
        <Show when={copied()}>
          <span class="turn-action-note" role="status">
            {copy.copied}
          </span>
        </Show>
      </footer>
    </article>
  )
}
