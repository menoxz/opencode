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
  /** Le retour à l'accueil, nommé : le bouton ne porte qu'une maison, le mot vit en `aria-label`. */
  home: string
  refresh: string
  steps: (count: number) => string
  /** L'action qui copie le prompt **exactement tel qu'il a été envoyé**. */
  copyPrompt: string
  /** L'action qui copie la réponse **exactement telle qu'elle a été reçue**. */
  copyAnswer: string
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
    home: "Home",
    refresh: "Reload messages",
    steps: (count) => (count === 1 ? "1 step" : `${count} steps`),
    copyPrompt: "Copy prompt",
    copyAnswer: "Copy answer",
    copied: "Copied",
  }
}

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
  /** Le libellé de la ligne **pendant** l'écriture — il nomme l'activité, pas le contenu. */
  reasoningLabel: string
  /** Le même mot, au passé, quand l'appel est fini (D-0009, arbitrage `Q1-a`). */
  reasoningThought: string
  /** La taille du brouillon, en caractères. */
  reasoningSize: (chars: number) => string
  /** Le mot d'exécution, puis le même suivi de la durée écoulée (D-0032). */
  working: string; workingFor: (duration: string) => string
  /**
   * L'attente du fournisseur : le harnais travaille mais plus aucune étape ne tourne. « Working… »
   * ne le dit pas, et l'écran paraît alors figé (mesuré : 13,5 s médian, 76 s p95 à cache chaud).
   */
  waiting: string; waitingFor: (duration: string) => string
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
  questionNext: string
  questionReview: string
  questionUnanswered: string
  questionCustom: string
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
    reasoning: (chars) => `${chars} characters`,
    reasoningLabel: "Thinking",
    reasoningThought: "Thought",
    reasoningSize: (chars) => `${chars} characters`,
    working: "Working…", workingFor: (duration) => `Working for ${duration}`,
    waiting: "Waiting for the model…", waitingFor: (duration) => `Waiting for the model for ${duration}`,
    retrying: "Retrying…",
    stop: "Stop",
    stopped: "Stopped",
    agent: "Agent",
    agentDefault: "Default agent",
    permissionTitle: "Permission required",
    permissionOnce: "Allow once",
    permissionAlways: "Always allow",
    permissionReject: "Deny",
    questionTitle: "A question for you",
    questionSend: "Answer",
    questionSkip: "Dismiss",
    questionNext: "Next",
    questionReview: "Review",
    questionUnanswered: "(not answered)",
    questionCustom: "Type your own answer",
    questionMultiple: "Pick one or more",
  }
}

export { hasInternalWord, INTERNAL_WORDS } from "./internal-words"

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

/**
 * Le **nom** d'un tour terminé — ce qu'il a fait, en clair (demande du 2026-11-08).
 *
 * Le compteur seul ne distinguait rien : mesuré sur une session réelle, 487 en-têtes de trajectoire ne
 * portaient que **44 libellés distincts**, et « 8 calls · 8 steps » couvrait à lui seul 101 tours.
 * Un volume n'est pas un contenu ; trois tours sans rien de commun affichaient la même ligne.
 *
 * Le nom est **dérivé**, jamais inventé : il ne coûte aucun appel, il ne peut pas arriver en retard,
 * et le même travail reçoit toujours le même mot. Deux composants :
 *
 * 1. **les verbes dominants** (trois au plus), du plus fréquent au moins fréquent, à égalité dans
 *    l'ordre d'apparition — c'est la nature du travail ;
 * 2. **la cible** : l'objet du dernier `edit`/`write`, c'est-à-dire ce que le tour a laissé derrière
 *    lui. Le dernier, pas le premier : c'est le fichier final qui résume le résultat.
 *
 * Il ne **juge** jamais : « runs tests », pas « vérifie proprement ». Un adjectif ne se dérive pas,
 * donc il mentirait à la première séquence inhabituelle. Un tour sans étape (réponse pure) n'a pas de
 * nom, et l'en-tête n'existe alors pas du tout (voir `Turn`).
 */
export function turnLabel(entries: readonly TurnEntry[]): string | undefined {
  const steps = entries.flatMap((entry) => (entry.kind === "step" ? [entry.step] : []))
  if (steps.length === 0) {
    /**
     * Un tour **sans outil** n'est pas un tour vide : il a réfléchi, et c'est tout ce qu'il a fait.
     * Mesuré le 2026-11-08 : ces tours n'affichaient **aucun nom** — l'en-tête de trajectoire se
     * réduisait à son icône, ce qui se lit comme un défaut d'affichage plutôt que comme un tour qui
     * n'a rien exécuté. Le nom dit le fait, sans broder : « thinks ».
     */
    const calls = entries.filter((entry) => entry.kind === "reasoning").length
    return calls > 0 ? "thinks" : undefined
  }

  const counts = new Map<string, number>()
  const order: string[] = []
  let target: string | undefined
  for (const step of steps) {
    const verb = toolVerb(step.tool)
    if (!counts.has(verb)) order.push(verb)
    counts.set(verb, (counts.get(verb) ?? 0) + 1)
    if (verb === "edits" || verb === "writes" || verb === "patches") {
      const object = stepObject(step).trim()
      if (object.length > 0) target = object
    }
  }

  const verbs = order
    .slice()
    .sort((a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0) || order.indexOf(a) - order.indexOf(b))
    .slice(0, 3)

  const name = verbs.join(", ")
  /**
   * Sans écriture, le nom porte l'**objet du dernier outil** (demande du 2026-11-08).
   *
   * Constat à l'écran : l'en-tête d'un bloc affichait « runs » seul, alors que la ligne qu'il contenait
   * disait « runs Typecheck and test fold on arc stop ». Un nom qui ne dit que le verbe ne distingue pas
   * deux exécutions du même type. L'objet vient de `stepObject` — la même source que la ligne, donc les
   * deux ne peuvent pas diverger.
   */
  if (!target) {
    const last = steps[steps.length - 1]
    const object = last ? stepObject(last).trim() : ""
    if (object.length === 0) return name
    const short = object.length > 40 ? `${object.slice(0, 39)}…` : object
    return `${name} ${short}`
  }
  const short = shortTarget(target)
  return `${name} — ${short}`
}

/**
 * La cible d'un nom est **le fichier**, pas son chemin. Mesuré sur une session réelle : sans ce
 * nettoyage, les noms sortaient en `runs, edits — packages\webui\src\screens\thread\threa…` — un
 * chemin tronqué au milieu, qui coûte plus de place qu'il n'apprend et ne se lit pas d'un regard
 * (relevé du 2026-11-08). Un nom sert à reconnaître un tour, pas à situer un fichier sur le disque.
 */
function shortTarget(target: string): string {
  const parts = target.split(/[\\/]/)
  const base = parts[parts.length - 1]?.trim() ?? ""
  const value = base.length > 0 ? base : target.trim()
  return value.length > 40 ? `${value.slice(0, 39)}…` : value
}
