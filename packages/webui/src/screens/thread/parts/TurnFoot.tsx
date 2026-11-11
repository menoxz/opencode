import { Show, createSignal } from "solid-js"
import { copyText } from "../../../ui/clipboard"
import { Icon } from "../../../ui/icons"
import { turnHour } from "../foot"
import { threadCopy } from "../model"

/**
 * `TurnFoot` — le pied d'un tour : copie du texte brut, puis l'heure (demande du 2026-11-11).
 *
 * **Une seule définition pour les deux rôles.** Le tour de l'utilisateur avait déjà l'heure et une
 * copie ; les redonner à celui de l'assistant avec une autre mise en page aurait fait deux pieds qui
 * divergent au premier changement. Ce qui diffère tient en un libellé (`label`), parce que le geste
 * n'est pas le même : copier sa propre demande n'est pas copier une réponse.
 *
 * Le débit en jetons par seconde a été **retiré** le même jour : une moyenne sur un tour qui alterne
 * appels d'outils et rédaction ne dit rien d'utile à la lecture.
 *
 * **Rien ne s'affiche tant que la session travaille** : c'est l'appelant qui décide (`Turn`), parce que
 * « terminé » est une propriété de la session, pas du pied.
 *
 * Ce que chaque information sert, et c'est ce qui justifie sa place :
 *  - **copie** : sortir la réponse du fil, brute, sans le balisage du rendu — `props.text` est le texte
 *    du tour, pas le DOM affiché ;
 *  - **heure** : situer le tour dans la journée. Elle vient du serveur ; sans elle, rien n'est affiché.
 */
export function TurnFoot(props: { text: string; label: string; at: number }) {
  const copy = threadCopy()
  const hour = () => turnHour(props.at)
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
      {/* `role="status"` : une copie silencieuse laisse douter qu'elle a eu lieu. */}
      <Show when={copied()}>
        <span class="turn-action-note" role="status">
          {copy.copied}
        </span>
      </Show>
      <Show when={hour()}>
        {(value) => (
          <time class="turn-time" datetime={new Date(props.at).toISOString()}>
            {value()}
          </time>
        )}
      </Show>
    </footer>
  )
}
