import { Show, createSignal } from "solid-js"
import { copyText } from "./clipboard"
import { Icon } from "./icons"

/**
 * `CodeBlock` — un bloc de code **en lecture**, avec sa langue et un bouton de copie.
 *
 * Trois décisions, toutes tirées de la nature du bloc :
 *
 * 1. **Un en-tête, pas un bouton flottant.** Le `pre` défile horizontalement (`overflow-x: auto`) :
 *    un bouton en position absolue défile avec le code et sort du cadre dès la première longue ligne.
 *    L'en-tête reste immobile parce qu'il n'est pas dans la zone qui défile.
 * 2. **Pas de coloration syntaxique, pas de numéros de ligne.** Un bloc dans une conversation a deux
 *    usages : le lire, le reprendre. La copie sert le second ; le reste serait du poids de rendu pour
 *    une ressemblance d'éditeur, sur un fil qui monte déjà des centaines de tours.
 * 3. **La copie porte le texte exact du bloc**, jamais le rendu : ce que `onCopy` reçoit est la chaîne
 *    d'origine, sans indentation ajoutée ni retour final.
 *
 * L'étiquette de langue n'est rendue que si la clôture en déclare une (`data-lang` absent sinon, comme
 * avant) — un bloc sans langue n'invente pas de libellé.
 */
export function CodeBlock(props: { lang?: string; text: string }) {
  const [copied, setCopied] = createSignal(false)
  let timer: ReturnType<typeof setTimeout> | undefined

  const copy = () => {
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
    <div class="md-code-block">
      <div class="md-code-bar">
        <Show when={props.lang}>
          {(lang) => <span class="md-code-lang">{lang()}</span>}
        </Show>
        <Show when={copied()}>
          {/* `role="status"` : une copie silencieuse laisse douter qu'elle a eu lieu. */}
          <span class="md-code-note" role="status">
            Copied
          </span>
        </Show>
        <button class="md-code-copy" type="button" aria-label="Copy code" onClick={copy}>
          <Icon name="copy" />
        </button>
      </div>
      <pre class="md-pre" data-lang={props.lang || undefined}>
        <code>{props.text}</code>
      </pre>
    </div>
  )
}
