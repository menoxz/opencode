import type { ApiMessage } from "../transport/session"

/**
 * La projection d'un fil — **pure**.
 *
 * Ce qui est affiché, et surtout ce qui ne l'est pas :
 *  - **le texte** des messages, utilisateur et assistant, dans l'ordre ;
 *  - **le nombre d'appels d'outils** par tour, comme une ligne discrète : c'est ce qui explique
 *    qu'un tour ait duré, sans noyer la réponse sous quinze lignes de `bash` ;
 *  - **jamais le raisonnement** (`type: "reasoning"`). C'est le brouillon du modèle, pas sa réponse :
 *    l'afficher double la longueur du fil pour une information qui ne se relit pas. Constaté sur une
 *    session réelle le 2026-11-03 : 14 parties dont 1 raisonnement de 1 800 mots pour 2 paragraphes
 *    de réponse. C'est une décision de densité, pas une censure — le compte des étapes reste visible.
 */

export type ThreadTurn = {
  id: string
  role: "user" | "assistant"
  text: string
  /** Nombre d'appels d'outils dans le tour : 0 pour un message utilisateur. */
  tools: number
  /** Horodatage de création, en ms ; 0 si le serveur ne le donne pas. */
  at: number
}

/** Une partie affichable : seul le texte l'est ; le reste est compté. */
function partText(part: ApiMessage["parts"][number]): string {
  if (part.type !== "text") return ""
  return typeof part.text === "string" ? part.text.trim() : ""
}

/**
 * Réduit une liste de messages en tours affichables.
 *
 * Un tour sans aucun texte est **conservé** s'il a des outils : c'est une action qui a eu lieu, et
 * la supprimer donnerait un fil où le modèle semble avoir répondu sans rien faire. Un tour sans
 * texte et sans outil disparaît — il n'informe de rien.
 */
export function threadTurns(messages: ApiMessage[]): ThreadTurn[] {
  const out: ThreadTurn[] = []

  for (const message of messages) {
    const role = message.info?.role === "user" ? "user" : "assistant"
    const texts = message.parts.map(partText).filter((value) => value.length > 0)
    const tools = message.parts.filter((part) => part.type === "tool" || part.type === "tool-result").length
    const text = texts.join("\n\n")

    if (!text && tools === 0) continue

    out.push({
      id: message.info?.id ?? `${role}-${out.length}`,
      role,
      text,
      tools,
      at: Number.isFinite(message.info?.time?.created) ? (message.info?.time?.created as number) : 0,
    })
  }

  return out
}

/** Le dernier message d'un fil est-il de l'assistant ? Sert à savoir si une réponse est en cours. */
export function lastIsAssistant(turns: ThreadTurn[]): boolean {
  return turns.length > 0 && turns[turns.length - 1].role === "assistant"
}

/** La copie d'un fil vide : ce qu'on montre avant le premier message. */
export function threadEmptyCopy(): { title: string; body: string } {
  return {
    title: "Nothing here yet",
    body: "Write a message below to start. The session keeps its history, so you can come back to it.",
  }
}
