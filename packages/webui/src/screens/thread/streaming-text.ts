import { createEffect, createSignal, onCleanup } from "solid-js"

/**
 * Le texte à afficher, rafraîchi **au plus toutes les `interval` millisecondes** pendant un stream.
 *
 * Pourquoi ce module existe (défaut signalé le 2026-11-11 : « le texte est tantôt rendu en markdown,
 * tantôt non, ça produit un flicker ») : `TurnText` coupait le texte au dernier paragraphe terminé et
 * rendait la **queue en texte brut**, le préfixe en Markdown. Chaque fois qu'un `\n\n` arrivait, les
 * mêmes caractères passaient de « brut » à « rendu » — le clignotement. La parade est une seule voie de
 * rendu Markdown sur le texte entier ; ce module n'apporte que ce qu'il faut pour que ce choix reste
 * tenable : re-parser à chaque delta serait coûteux, donc on borne la cadence.
 *
 * Le bornage est un **throttle**, pas un debounce : un debounce ne rafraîchirait rien tant que les
 * deltas s'enchaînent, donc le texte se figerait pendant l'écriture — l'inverse du but.
 */
export function createStreamingText(
  source: () => string,
  streaming: () => boolean | undefined,
  interval = 80,
): () => string {
  const [shown, setShown] = createSignal(source())
  let last = 0
  let timer: ReturnType<typeof setTimeout> | undefined

  const flush = () => {
    timer = undefined
    last = Date.now()
    setShown(source())
  }

  createEffect(() => {
    const text = source()
    if (!streaming()) {
      // Au repos, le texte est exact : aucun délai à respecter, et pas de minuteur qui traîne.
      if (timer) {
        clearTimeout(timer)
        timer = undefined
      }
      last = Date.now()
      setShown(text)
      return
    }
    const wait = interval - (Date.now() - last)
    if (wait <= 0) {
      flush()
      return
    }
    if (!timer) timer = setTimeout(flush, wait)
  })

  onCleanup(() => {
    if (timer) clearTimeout(timer)
  })

  return shown
}
