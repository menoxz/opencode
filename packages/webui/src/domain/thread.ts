import type { StepPart, StreamMessage } from "./stream"

/**
 * La projection du fil — **pure**, et son entrée est désormais un message du flux, plus un message du
 * transport (ADR-016 décision 3) : `domain` ne dépend d'aucun type de `transport`.
 *
 * Ce qui est affiché, et surtout ce qui ne l'est pas :
 *  - **le texte** des messages, utilisateur et assistant, dans l'ordre ;
 *  - **les étapes d'exécution** avec leur état, une ligne chacune : c'est ce qui répond à « qu'est-ce
 *    qu'il fait en ce moment ? », la seule question qu'on se pose devant un agent qui travaille ;
 *  - **jamais le raisonnement** : il n'entre même pas dans l'état (`domain/stream.ts#toPart`).
 */

export type StepView = StepPart & {
  /** Durée d'un pas terminé, ou temps écoulé d'un pas en cours. */
  elapsedMs?: number
}

export type ThreadTurn = {
  id: string
  role: "user" | "assistant"
  text: string
  steps: StepView[]
  /**
   * Le raisonnement du tour, **replié**, et **agrégé** : un tour peut produire des dizaines de blocs de
   * brouillon, et 156 lignes « Reasoning · N characters » au repos transformaient un fil de 33 tours en
   * bruit (mesuré le 2026-11-03). Un seul bloc par tour, joints par un filet.
   */
  reasoning: string
  /** Horodatage de création, en ms ; 0 si le serveur ne le donne pas. */
  at: number
  /** Une étape tourne encore dans ce tour : le rendu peut dire « en cours ». */
  streaming: boolean
}

function elapsed(step: StepPart, now: number): number | undefined {
  if (step.startedAt === undefined) return undefined
  return Math.max(0, (step.endedAt ?? now) - step.startedAt)
}

/**
 * Réduit les messages en tours affichables.
 *
 * Un tour sans texte est **conservé** s'il a des étapes : c'est une action qui a eu lieu, et la
 * supprimer donnerait un fil où le modèle semble avoir répondu sans rien faire. Un tour sans texte et
 * sans étape disparaît — il n'informe de rien.
 *
 * `now` est passé, jamais lu : une projection qui appelle `Date.now()` ne se teste pas, et deux rendus
 * du même état donneraient deux durées différentes.
 */
export function threadTurns(messages: readonly StreamMessage[], now = Date.now()): ThreadTurn[] {
  const out: ThreadTurn[] = []

  for (const message of messages) {
    // Le serveur joint au message de l utilisateur des parts qu il a fabriquees : injections de contexte,
    // rapport de gardes. Elles portent `synthetic` / `ignored` (mesure du 2026-11-07 sur
    // GET /session/{id}/message : 4 parts, dont 3 marquees). Le prompt affiche est celui de l utilisateur,
    // pas le paquet envoye au modele.
    const texts = message.parts.flatMap((part) =>
      part.kind === "text" && !part.synthetic && !part.ignored ? [part.text.trim()] : [],
    )
    const text = texts.filter((value) => value.length > 0).join("\n\n")
    const steps = message.parts.flatMap((part) =>
      part.kind === "step" ? [{ ...part, elapsedMs: elapsed(part, now) }] : [],
    )
    const reasoning = message.parts
      .flatMap((part) => (part.kind === "reasoning" ? [part.text.trim()] : []))
      .filter((value) => value.length > 0)
      .join("\n\n")

    if (!text && steps.length === 0) continue

    out.push({
      id: message.id,
      role: message.role,
      text,
      steps,
      reasoning,
      at: message.created ?? 0,
      streaming: steps.some((step) => step.state === "running" || step.state === "pending"),
    })
  }

  return out
}

/** Le dernier message d'un fil est-il de l'assistant ? Sert à savoir si une réponse est en cours. */
export function lastIsAssistant(turns: readonly ThreadTurn[]): boolean {
  return turns.length > 0 && turns[turns.length - 1].role === "assistant"
}

/** La copie d'un fil vide : ce qu'on montre avant le premier message. */
export function threadEmptyCopy(): { title: string; body: string } {
  return {
    title: "Nothing here yet",
    body: "Write a message below to start. The session keeps its history, so you can come back to it.",
  }
}

/**
 * Une durée lisible : `0.4s`, `12s`, `1m 04s`. Jamais de millisecondes brutes — à l'écran, `1 240 ms`
 * oblige à convertir pour savoir si c'est long.
 */
export function formatDuration(ms: number | undefined): string {
  if (ms === undefined) return ""
  const seconds = ms / 1000
  if (seconds < 1) return `${(Math.round(seconds * 10) / 10).toFixed(1)}s`
  if (seconds < 60) return `${Math.round(seconds)}s`
  const minutes = Math.floor(seconds / 60)
  const rest = Math.round(seconds % 60)
  return `${minutes}m ${String(rest).padStart(2, "0")}s`
}
