import { Show, createSignal, onCleanup } from "solid-js"
import { Icon } from "../../../ui/icons"

type Recognition = {
  lang: string
  interimResults: boolean
  continuous: boolean
  start: () => void
  stop: () => void
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null
  onend: (() => void) | null
  onerror: (() => void) | null
}

/**
 * `MicButton` — la dictée, **seulement là où le navigateur sait la faire**.
 *
 * Le bouton n'est pas rendu quand `SpeechRecognition` n'existe pas (Firefox, la plupart des navigateurs
 * hors Chrome) : un micro qui ne fait rien au clic serait exactement le bouchon interdit. Là où il
 * existe, il fait une chose et la dit — il écoute, il écrit le texte reconnu, il s'arrête au clic suivant
 * ou quand la reconnaissance rend la main.
 *
 * La langue suit celle du document (`documentElement.lang`) : dicter en français un écran anglais mais
 * francophone produirait des phrases inutilisables.
 */
export function MicButton(props: { onText: (text: string) => void; disabled?: boolean }) {
  const Ctor = (): (new () => Recognition) | undefined => {
    const scope = globalThis as unknown as {
      SpeechRecognition?: new () => Recognition
      webkitSpeechRecognition?: new () => Recognition
    }
    return scope.SpeechRecognition ?? scope.webkitSpeechRecognition
  }

  const [listening, setListening] = createSignal(false)
  let active: Recognition | undefined

  const stop = () => {
    active?.stop()
    active = undefined
    setListening(false)
  }

  onCleanup(stop)

  const start = () => {
    const Recognition = Ctor()
    if (!Recognition) return
    const recognition = new Recognition()
    recognition.lang = document.documentElement.lang || navigator.language || "en-US"
    recognition.interimResults = false
    recognition.continuous = false
    recognition.onresult = (event) => {
      const first = event.results?.[0]?.[0]?.transcript
      if (typeof first === "string" && first.trim().length > 0) props.onText(first.trim())
    }
    recognition.onend = () => setListening(false)
    recognition.onerror = () => setListening(false)
    active = recognition
    setListening(true)
    recognition.start()
  }

  return (
    <Show when={Ctor()}>
      <button
        class="start-icon"
        classList={{ "is-listening": listening() }}
        type="button"
        aria-label={listening() ? "Stop dictation" : "Dictate"}
        aria-pressed={listening() ? "true" : "false"}
        disabled={props.disabled}
        onClick={() => (listening() ? stop() : start())}
      >
        <Icon name="mic" size={16} />
      </button>
    </Show>
  )
}
