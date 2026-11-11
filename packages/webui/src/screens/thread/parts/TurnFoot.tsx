import { Show, createSignal } from "solid-js"
import type { StreamTokens } from "../../../domain/stream"
import { copyText } from "../../../ui/clipboard"
import { Icon } from "../../../ui/icons"
import { threadCopy } from "../model"
import { turnFoot } from "../foot"

/**
 * `TurnFoot` — le pied d'un tour : copie du texte brut, débit, heure (demande du 2026-11-11).
 *
 * **Une seule définition pour les deux rôles.** Le tour de l'utilisateur avait déjà l'heure et une
 * copie ; les redonner à celui de l'assistant avec une autre mise en page aurait fait deux pieds qui
 * divergent au premier changement. Ce qui diffère tient en un libellé (`label`), parce que le geste
 * n'est pas le même : copier sa propre demande n'est pas copier une réponse.
 *
 * **Rien ne s'affiche tant que le tour travaille** : c'est l'appelant qui décide (`Turn`), parce que
 * « terminé » est une propriété du tour, pas du pied. Un débit affiché pendant l'écoulement se lirait
 * comme une mesure alors qu'il est en train de se calculer.
 *
 * Ce que chaque information sert, et c'est ce qui justifie sa place :
 *  - **copie** : sortir la réponse du fil, brute, sans le balisage du rendu — `props.text` est le texte
 *    du tour, pas le DOM affiché ;
 *  - **débit** : savoir si ce tour a coûté trente secondes pour trois lignes ou pour trois pages ;
 *  - **heure** : situer le tour dans la journée. `at` vient du serveur ; à `0`, rien n'est affiché
 *    plutôt qu'une heure inventée.
 */
export function TurnFoot(props: {
  text: string
  /** Le libellé de l'action de copie (`Copy prompt`, `Copy answer`). */
  label: string
  tokens?: StreamTokens
  durationMs?: number
  at: number
}) {
  const copy = threadCopy()
  const foot = () => turnFoot({ tokens: props.tokens, durationMs: props.durationMs, at: props.at })
  const [copied, setCopied] = createSignal(false)
  let timer: ReturnType<typeof setTimeout> | undefined

  /**
   * Copie **le texte exact du tour** — pas celui du rendu : le Markdown affiché ajoute des nœuds, il ne
   * doit rien ajouter au presse-papier.
   */
  const copyTurn = () => {
    void copyText(props.text)
      .then(() => {
        setCopied(true)
        clearTimeout(timer)
        // Le retour s'efface seul : un « Copied » permanent finirait par mentir sur la dernière action.
        timer = setTimeout(() => setCopied(false), 1600)
      })
      .catch(() => setCopied(false))
  }

  return (
    <footer class="turn-foot">
      <button class="turn-action" type="button" aria-label={props.label} onClick={copyTurn}>
        <Icon name="copy" />
      </button>
      {/* `aria-live` : une copie silencieuse laisse douter qu'elle a eu lieu. */}
      <Show when={copied()}>
        <span class="turn-action-note" role="status">
          {copy.copied}
        </span>
      </Show>
      <Show when={foot().rate}>{(rate) => <span class="turn-rate">{rate()}</span>}</Show>
      <Show when={foot().hour}>
        {(hour) => (
          <time class="turn-time" datetime={new Date(props.at).toISOString()}>
            {hour()}
          </time>
        )}
      </Show>
    </footer>
  )
}
