import { Show, createSignal } from "solid-js"
import { Icon } from "../../../ui/icons"
import { threadCopy } from "../model"
import { TurnText } from "./TurnText"

/**
 * `TurnUser` — le tour de l'utilisateur : la trace d'une demande **déjà envoyée**.
 *
 * Trois décisions, chacune tirée de la nature de ce bloc et non du gout :
 *
 * 1. **Il est en lecture.** Un prompt est immuable par nature : le réécrire falsifie l'historique et
 *    rend toute comparaison demande/réponse impossible. La seule action offerte est donc **copier** —
 *    pure, sans effet de bord, et c'est le geste qui vérifie « qu'est-ce que j'ai réellement demandé ».
 *    « Réessayer » et « éditer » changeraient la demande : ils appartiennent au fil, pas à ce bloc, qui
 *    n'a pas à connaître le transport.
 * 2. **Il ne s'aligne pas à droite.** Le fil est une colonne de lecture ; un bloc poussé à droite oblige
 *    l'œil à changer de marge à chaque tour. La distinction se fait par le fond et le libellé de rôle
 *    (mesuré : fond 4 %, libellé « You »), pas par le côté ni par une couleur d'accent (ADR-013).
 * 3. **Le rôle est porté par le DOM** (`data-role`, libellé lisible), pas seulement par une classe :
 *    un lecteur d'écran n'entend pas un `margin-left`.
 *
 * Ce qu'il n'affiche jamais : étapes, raisonnement, état de flux, durée, compteur. Un prompt utilisateur
 * est complet au moment de l'envoi ; le montrer « en cours » serait un mensonge d'interface.
 */
export function TurnUser(props: { text: string }) {
  const copy = threadCopy()
  const [copied, setCopied] = createSignal(false)
  let timer: ReturnType<typeof setTimeout> | undefined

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
        // Le retour s'effacce seul : un « Copied » permanent finirait par mentir sur la dernière action.
        timer = setTimeout(() => setCopied(false), 1600)
      })
      .catch(() => setCopied(false))
  }

  return (
    <article class="turn is-user" data-role="user">
      <header class="turn-head">
        <span class="turn-role">{copy.you}</span>
        <div class="turn-actions">
          <button class="turn-action" type="button" aria-label={copy.copyPrompt} onClick={copyPrompt}>
            <Icon name="copy" />
          </button>
          {/* `aria-live` : une copie silencieuse laisse douter qu'elle a eu lieu. */}
          <Show when={copied()}>
            <span class="turn-action-note" role="status">
              {copy.copied}
            </span>
          </Show>
        </div>
      </header>

      <TurnText text={props.text} role="user" />
    </article>
  )
}
