import { Show, createSignal } from "solid-js"
import { Button } from "../../../ui/button"
import { Icon } from "../../../ui/icons"
import { threadCopy } from "../model"

/**
 * `Composer` — la saisie d'un message, et le seul contrôle d'écriture du fil.
 *
 * Trois choix, chacun tenu par une raison :
 *  - **Entrée envoie, Maj+Entrée va à la ligne** : c'est la convention d'un fil de discussion ; un
 *    champ où Entrée ne fait rien se remplit de messages non envoyés ;
 *  - **la zone de saisie ne s'agrandit pas toute seule** : deux lignes fixes, redimensionnables à la
 *    main. Une croissance automatique fait sauter le bouton sous le curseur au moment où on l'atteint ;
 *  - **le brouillon survit à un échec** : on ne vide la zone qu'après confirmation de l'envoi, sinon
 *    un refus du serveur efface le texte qu'on vient d'écrire.
 */
export function Composer(props: { disabled?: boolean; onSend: (text: string) => boolean | Promise<boolean> }) {
  const copy = threadCopy()
  const [value, setValue] = createSignal("")
  const [sending, setSending] = createSignal(false)

  const submit = async () => {
    const text = value().trim()
    if (!text || props.disabled || sending()) return
    setSending(true)
    try {
      const accepted = await props.onSend(text)
      if (accepted) setValue("")
    } finally {
      setSending(false)
    }
  }

  return (
    <form
      class="composer"
      onSubmit={(event) => {
        event.preventDefault()
        void submit()
      }}
    >
      <textarea
        class="composer-input"
        aria-label="Message"
        placeholder={copy.placeholder}
        rows={2}
        value={value()}
        disabled={props.disabled}
        onInput={(event) => setValue(event.currentTarget.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault()
            void submit()
          }
        }}
      />
      <div class="composer-actions">
        <Show when={sending()}>
          <span class="composer-note">{copy.sending}</span>
        </Show>
        <Button
          type="submit"
          icon={<Icon name="send" />}
          disabled={props.disabled || sending() || value().trim().length === 0}
        >
          {copy.send}
        </Button>
      </div>
    </form>
  )
}
