/**
 * La copie du fil — **pure**, comme celle de l'accueil, et pour la même raison : c'est ici qu'un test
 * peut refuser le retour du vocabulaire interne à l'écran (`busy`, `part`, `transport`, `sse`…).
 *
 * Ce que l'écran doit dire, en trois lignes : ce qu'est un message, ce qui se passe pendant l'envoi,
 * et ce qui se passe quand le serveur refuse. Rien de plus : un fil n'a pas de plaquette.
 */

export type ThreadCopy = {
  send: string
  placeholder: string
  sending: string
  emptyTitle: string
  emptyBody: string
  back: string
  refresh: string
  steps: (count: number) => string
  you: string
  assistant: string
}

export function threadCopy(): ThreadCopy {
  return {
    send: "Send",
    placeholder: "Write a message…",
    sending: "Sending…",
    emptyTitle: "Nothing here yet",
    emptyBody: "Write a message below to start. The session keeps its history, so you can come back to it.",
    back: "Back to sessions",
    refresh: "Reload messages",
    steps: (count) => (count === 1 ? "1 step" : `${count} steps`),
    you: "You",
    assistant: "Assistant",
  }
}

/** Les mots qui n'ont rien à faire à l'écran. Comparaison sur des mots entiers, sans casse. */
export const INTERNAL_WORDS = ["busy", "part", "parts", "token", "tokens", "guard", "injection", "transport", "sse", "sdk"] as const

export function hasInternalWord(text: string): boolean {
  const words = text.toLowerCase().match(/[a-z_]+/g) ?? []
  return words.some((word) => (INTERNAL_WORDS as readonly string[]).includes(word))
}
