/**
 * La copie du fil — **pure**, comme celle de l'accueil, et pour la même raison : c'est ici qu'un test
 * peut refuser le retour du vocabulaire interne à l'écran (`busy`, `part`, `token`…).
 *
 * Ce que l'écran doit dire, en trois lignes : ce qu'est un message, ce qui se passe pendant l'envoi,
 * et ce qui se passe quand le serveur refuse. Rien de plus : un fil n'a pas de plaquette.
 */

import type { StepView, TurnEntry } from "../../domain/thread"
import { stepObject, toolVerb } from "./step-identity"

export type ThreadCopy = {
  send: string
  /** Le libellé du bouton qui ouvre le sélecteur de fichiers. */
  attach: string
  placeholder: string
  sending: string
  emptyTitle: string
  emptyBody: string
  /** Le texte affiché pendant le chargement initial d'une session (distinct d'une session vide). */
  loadingSession: string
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
    loadingSession: "Loading the session…",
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
  /** Le libellé de la ligne de raisonnement — il nomme l'activité, pas le contenu. */
  reasoningLabel: string
  /** L'état d'un raisonnement encore en cours d'écriture. */
  reasoningThinking: string
  /** L'état d'un raisonnement terminé. */
  reasoningThought: string
  /** La taille du brouillon, en caractères. */
  reasoningSize: (chars: number) => string
  retrying: string
  stop: string
  stopped: string
  agent: string
  agentDefault: string
  permissionTitle: string
  permissionOnce: string
  permissionAlways: string
  permissionReject: string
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
    reasoningLabel: "Reasoning",
    reasoningThinking: "thinking",
    reasoningThought: "thought",
    reasoningSize: (chars) => `${chars} characters`,
    retrying: "Retrying…",
    stop: "Stop",
    stopped: "Stopped",
    agent: "Agent",
    agentDefault: "Default agent",
    permissionTitle: "Permission required",
    permissionOnce: "Allow once",
    permissionAlways: "Always allow",
    permissionReject: "Deny",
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

/* L'identité des sorties d'outils (famille, verbe, objet, échec, sortie vide) vit désormais dans
   `step-identity.ts` : elle sert au rendu et se teste sans DOM, ce qui n'était pas le cas ici. */

/**
 * L'étape **en cours** d'une séquence, s'il y en a une (demande du 2026-11-08).
 *
 * On cherche la dernière : une file d'outils peut avoir plusieurs entrées `pending` d'avance, et
 * c'est la plus récente qui décrit ce qui se passe. Une étape `executed` ou `failed` n'est pas « en
 * cours » — l'en-tête doit se taire dès que le tour a fini, sinon le fil parle encore quand rien
 * n'arrive.
 */
export function runningStep(entries: readonly TurnEntry[]): StepView | undefined {
  for (let index = entries.length - 1; index >= 0; index -= 1) {
    const entry = entries[index]
    if (entry.kind !== "step") continue
    if (entry.step.state === "running" || entry.step.state === "pending") return entry.step
    return undefined
  }
  return undefined
}

/**
 * La ligne de l'outil en cours, prête à afficher dans l'en-tête de trajectoire —
 * « runs npm test », « finds src/**​/*.ts ».
 *
 * Elle n'est **pas** un résumé du tour : c'est la même identité que la ligne d'étape
 * (`toolVerb` + `stepObject`), pour qu'un même appel se lise pareil dans l'en-tête et dans la trace.
 */
export function runningPreview(entries: readonly TurnEntry[]): string | undefined {
  const step = runningStep(entries)
  if (!step) return undefined
  return `${toolVerb(step.tool)} ${stepObject(step)}`.trim()
}
