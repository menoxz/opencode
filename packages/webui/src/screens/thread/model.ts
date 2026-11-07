/**
 * La copie du fil — **pure**, comme celle de l'accueil, et pour la même raison : c'est ici qu'un test
 * peut refuser le retour du vocabulaire interne à l'écran (`busy`, `part`, `token`…).
 *
 * Ce que l'écran doit dire, en trois lignes : ce qu'est un message, ce qui se passe pendant l'envoi,
 * et ce qui se passe quand le serveur refuse. Rien de plus : un fil n'a pas de plaquette.
 */

import type { IconName } from "../../ui/icons"

export type ThreadCopy = {
  send: string
  /** Le libellé du bouton qui ouvre le sélecteur de fichiers. */
  attach: string
  placeholder: string
  sending: string
  emptyTitle: string
  emptyBody: string
  back: string
  refresh: string
  steps: (count: number) => string
  /** L'action qui copie le prompt **exactement tel qu'il a été envoyé**. */
  copyPrompt: string
  /** Le retour, annoncé par `aria-live` : une copie silencieuse laisse douter qu'elle a eu lieu. */
  copied: string
}

export function threadCopy(): ThreadCopy {
  return {
    send: "Send",
    attach: "Attach files",
    placeholder: "Write a message…",
    sending: "Sending…",
    emptyTitle: "Nothing here yet",
    emptyBody: "Write a message below to start. The session keeps its history, so you can come back to it.",
    back: "Back to sessions",
    refresh: "Reload messages",
    steps: (count) => (count === 1 ? "1 step" : `${count} steps`),
    copyPrompt: "Copy prompt",
    copied: "Copied",
  }
}

/** Les mots qui n'ont rien à faire à l'écran. Comparaison sur des mots entiers, sans casse. */
export const INTERNAL_WORDS = ["busy", "part", "parts", "token", "tokens", "guard", "injection", "transport", "sse", "sdk"] as const

/**
 * La copie du **fil vivant** : ce que l'écran dit pendant qu'il se passe quelque chose.
 *
 * Trois états d'exécution ont été demandés (`pending`, `running`, `executed`) ; il y en a **quatre**
 * à l'écran, parce qu'un outil peut échouer et qu'un échec affiché comme un succès est la seule
 * information qui empêche de décider s'il faut relancer (ADR-016 décision 4).
 */
export type StreamCopy = {
  stepState: Record<"pending" | "running" | "executed" | "failed", string>
  /** Les deux étiquettes qui distinguent **ce qu'on a demandé** de **ce qui a été rendu**. */
  input: string
  output: string
  reasoning: (chars: number) => string
  connected: string
  reconnecting: string
  retrying: string
  stop: string
  stopped: string
  agent: string
  agentDefault: string
  permissionTitle: string
  permissionOnce: string
  permissionAlways: string
  permissionReject: string
  permissionPatterns: (count: number) => string
  questionTitle: string
  questionSend: string
  questionSkip: string
  questionMultiple: string
}

export function streamCopy(): StreamCopy {
  return {
    stepState: {
      pending: "queued",
      running: "running",
      executed: "done",
      failed: "failed",
    },
    input: "Input",
    output: "Output",
    reasoning: (chars) => `Reasoning · ${chars} characters`,
    connected: "Live",
    reconnecting: "Reconnecting…",
    retrying: "Retrying…",
    stop: "Stop",
    stopped: "Stopped",
    agent: "Agent",
    agentDefault: "Default agent",
    permissionTitle: "Permission required",
    permissionOnce: "Allow once",
    permissionAlways: "Always allow",
    permissionReject: "Deny",
    permissionPatterns: (count) => (count === 1 ? "1 path" : `${count} paths`),
    questionTitle: "The agent is asking",
    questionSend: "Answer",
    questionSkip: "Dismiss",
    questionMultiple: "Pick one or more",
  }
}

export function hasInternalWord(text: string): boolean {
  const words = text.toLowerCase().match(/[a-z_]+/g) ?? []
  return words.some((word) => (INTERNAL_WORDS as readonly string[]).includes(word))
}

/**
 * L'icône d'une **famille** d'outils, pas d'un outil : il y a plus de cinquante outils dans le
 * harnais, et une icône par nom serait une planche de pictogrammes que personne n'apprend. Huit
 * familles suffisent à reconnaître « ce qui a été exécuté » d'un coup d'œil, et l'inconnu a la sienne
 * plutôt que rien — une ligne sans icône se lit comme un défaut de rendu.
 *
 * La table est ordonnée : le premier préfixe qui correspond gagne, donc `read` avant `rea` si les
 * deux existaient un jour.
 */
export function toolIcon(tool: string): IconName {
  const name = tool.toLowerCase()
  const families: ReadonlyArray<readonly [readonly string[], IconName]> = [
    [["bash", "shell", "pty", "exec"], "terminal"],
    [["read", "grep", "glob", "list", "find", "search"], "search"],
    [["edit", "write", "patch", "multiedit", "apply"], "pencil"],
    [["fetch", "web", "browser", "http"], "globe"],
    [["task", "subagent", "agent", "delegate"], "bot"],
    [["todo", "plan", "goal"], "list"],
    [["question", "permission", "ask", "confirm"], "shield"],
  ]
  for (const [prefixes, icon] of families) {
    if (prefixes.some((prefix) => name.includes(prefix))) return icon
  }
  return "puzzle"
}
