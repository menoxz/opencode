import { getJSON, postJSON } from "./client"
import type { Group, Message, Performative } from "../domain/groups"

/**
 * Les routes de la messagerie d'agents — ACM/1 côté HTTP.
 *
 * Deux appels, deux gestes : lire la boîte (GET) et écrire au groupe (POST). Le transport ne décide
 * ni quand ni pourquoi ; l'écran le fait, et une écriture n'est jamais déclenchée sans geste.
 */

export type MailboxView = { groups: Group[]; messages: Message[] }
export type SendBody = { group?: string; to?: string; performative: Performative; text: string; subject?: string }
export type SendResult = { id: string; delivered: number; receivers: string[] }

export const mailboxPath = (sessionID: string) => `/session/${sessionID}/mailbox`
export const messagePath = (sessionID: string) => `/session/${sessionID}/message`

export function fetchMailbox(sessionID: string, signal?: AbortSignal): Promise<MailboxView> {
  return getJSON<MailboxView>(mailboxPath(sessionID), signal)
}

export function sendAgentMessage(sessionID: string, body: SendBody): Promise<SendResult> {
  return postJSON<SendResult>(messagePath(sessionID), body)
}
