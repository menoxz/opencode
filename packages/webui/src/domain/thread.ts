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
   * Les raisonnements du tour, **un par appel au modèle**, dans l'ordre où le serveur les a produits.
   *
   * Avant, ils étaient **concaténés** en une seule chaîne : la projection faisait un `join` de toutes
   * les parties `reasoning` du message. Mesure du 2026-11-08 sur une session réelle de 686 messages :
   * 3 079 parties `reasoning` pour 465 messages d'assistant — 6,6 appels par message — et le fil ne
   * rendait qu'un bloc de raisonnement par message, soit 460 sur 3 079. Les cinq sixièmes des
   * raisonnements n'existaient pas à l'écran.
   *
   * La liste est conservée entière ; c'est le rendu qui décide de plier (voir `ReasoningLine`), pas la
   * projection qui décide de jeter.
   */
  reasonings: ReasoningBlock[]
  /** Horodatage de création, en ms ; 0 si le serveur ne le donne pas. */
  at: number
  /** Une étape tourne encore dans ce tour : le rendu peut dire « en cours ». */
  streaming: boolean
}

/** Un appel au modèle et son brouillon. */
export type ReasoningBlock = {
  id: string
  text: string
  /**
   * Durée du bloc, en ms. Absente quand le serveur n'a donné aucune borne : « on ne sait pas » et
   * « zéro » ne s'affichent pas pareil.
   */
  ms?: number
  /** Ce bloc est encore en cours d'écriture. */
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
    // Le raisonnement est **mesuré**, pas seulement compté : le serveur borne chaque bloc
    // (`part.time.start` / `end`, mesuré le 2026-11-07), et un bloc sans `end` est en cours. C'est ce
    // qui permet à la ligne de dire « thinking » puis « thought · 4,3 s » plutôt qu'un nombre de
    // caractères, qui ne dit ni combien de temps l'agent a cherché, ni s'il cherche encore.
    //
    // Un bloc par partie, jamais un `join` : chaque appel au modèle produit le sien, et les fondre en
    // une chaîne faisait disparaître les cinq sixièmes des raisonnements d'une session réelle (mesuré
    // le 2026-11-08 : 3 079 parties, 460 blocs rendus).
    const reasonings: ReasoningBlock[] = message.parts.flatMap((part) => {
      if (part.kind !== "reasoning") return []
      const value = part.text.trim()
      if (value.length === 0) return []
      return [
        {
          id: part.id,
          text: value,
          ms:
            part.startedAt === undefined
              ? undefined
              : Math.max(0, (part.endedAt ?? now) - part.startedAt),
          streaming: part.startedAt !== undefined && part.endedAt === undefined,
        },
      ]
    })

    // Un tour qui ne contient **que** du raisonnement doit apparaître : c'est le moment où l'agent
    // réfléchit avant d'agir, et le supprimer rendait invisible le début de chaque appel d'outil
    // (constaté le 2026-11-07 en écrivant la ligne de raisonnement — le tour valait `undefined`).
    if (!text && reasonings.length === 0 && steps.length === 0) continue

    out.push({
      id: message.id,
      role: message.role,
      text,
      steps,
      reasonings,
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

/**
 * Deux projections de fil montrent-elles la même chose ?
 *
 * Sert de `equals` à un `createMemo` (voir `screens/thread/Thread.tsx`) : `<For>` de Solid recrée un
 * composant dès que la **référence** d'un élément change, et `threadTurns` en produit de nouvelles à
 * chaque appel. Sans ce comparateur, chaque événement du flux — même sans changement visible —
 * détruisait et reconstruisait toute la liste : mesuré le 2026-11-07, 4 tours remplacés 4 fois de
 * suite après un simple changement de session, ce qui se voyait comme un clignotement.
 *
 * La comparaison est **exacte** sur tout ce qui s'affiche, jamais approximative : un `equals` trop
 * indulgent figerait un contenu périmé à l'écran, ce qui est pire qu'un rendu de trop.
 */
export function turnsEqual(a: readonly ThreadTurn[], b: readonly ThreadTurn[]): boolean {
  if (a === b) return true
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) if (!sameTurn(a[i], b[i])) return false
  return true
}

function sameTurn(a: ThreadTurn, b: ThreadTurn): boolean {
  return (
    a.id === b.id &&
    a.role === b.role &&
    a.text === b.text &&
    a.at === b.at &&
    a.streaming === b.streaming &&
    a.reasonings.length === b.reasonings.length &&
    a.reasonings.every((block, index) => sameReasoning(block, b.reasonings[index])) &&
    a.steps.length === b.steps.length &&
    a.steps.every((step, index) => sameStep(step, b.steps[index]))
  )
}

/** L'égalité porte sur le texte **et** sur l'état : un bloc qui finit de s'écrire doit re-rendre. */
function sameReasoning(a: ReasoningBlock, b: ReasoningBlock): boolean {
  return a.id === b.id && a.text === b.text && a.ms === b.ms && a.streaming === b.streaming
}

function sameStep(a: StepView, b: StepView): boolean {
  return (
    a.callID === b.callID &&
    a.state === b.state &&
    a.title === b.title &&
    a.input === b.input &&
    a.output === b.output &&
    a.elapsedMs === b.elapsedMs &&
    // `stepMeta` reconstruit un objet à chaque projection : la comparaison porte donc sur les
    // valeurs, pas sur les références.
    JSON.stringify(a.meta ?? null) === JSON.stringify(b.meta ?? null)
  )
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
  // Sous la seconde, l'unité est la **milliseconde** (demande du 2026-11-07) : auparavant tout ce qui
  // était sous 50 ms s'affichait `0.0s`, et un appel d'outil rapide se lisait comme instantané alors
  // qu'il avait duré 4 ms ou 40 ms — deux choses différentes. Mesuré sur une session réelle : la
  // quasi-totalité des `done` affichaient `0.0s`.
  if (ms < 1000) return `${Math.round(ms)}ms`
  const seconds = ms / 1000
  if (seconds < 60) return `${Math.round(seconds)}s`
  const minutes = Math.floor(seconds / 60)
  const rest = Math.round(seconds % 60)
  return `${minutes}m ${String(rest).padStart(2, "0")}s`
}
