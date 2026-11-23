import type { StepPart, StreamError, StreamMessage } from "./stream"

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
  /**
   * Le **message du serveur** qui porte ce pas — la moitié « message » de l'identifiant d'audit
   * (`screens/thread/audit-id.ts`, `AC-10`a).
   *
   * Il n'est pas recopié depuis la partie : le serveur ne le stocke pas dessus, la réduction le reçoit
   * de l'événement. La projection le rattache donc ici, au moment où elle sait encore de quel message
   * la partie vient. Absent, la ligne reste rendue — elle n'est simplement pas auditable.
   */
  messageID?: string
}

export type ThreadTurn = {
  id: string
  role: "user" | "assistant"
  text: string
  /**
   * La séquence réelle du tour : chaque partie du message, **dans l'ordre où le modèle l'a produite**.
   *
   * C'est la distinction demandée le 2026-11-08 entre un **message** et un **step**. Un message
   * d'assistant n'est pas un appel au modèle : c'est une suite d'appels, chacun produisant son
   * raisonnement, ses outils, parfois du texte. Le rendu précédent groupait tous les steps, puis le
   * texte, puis un raisonnement agrégé — trois blocs qui ne disaient plus dans quel ordre les choses
   * s'étaient passées. Une seule liste ordonnée rétablit la trajectoire : réfléchir → agir → lire →
   * réfléchir.
   *
   * Le volume est réel (3 079 raisonnements et 3 952 étapes sur une session mesurée) : c'est le rendu
   * qui tient la densité, en n'affichant qu'une ligne par entrée au repos.
   */
  entries: TurnEntry[]
  /** Horodatage de création, en ms ; 0 si le serveur ne le donne pas. */
  at: number
  /**
   * Le tour est **terminé**, au sens du serveur : il a daté sa fin (`info.time.completed`).
   *
   * C'est le seul fait qui autorise le pied de tour (copie, heure — demande du 2026-11-11).
   * `streaming` ne pouvait pas servir : il se déduit des étapes en cours, donc il retombe à `false`
   * entre deux étapes, pendant que le modèle écrit du texte. Le pied apparaissait alors au milieu du
   * tour, puis disparaissait à l'étape suivante.
   */
  done: boolean
  /** Une étape tourne encore dans ce tour : le rendu peut dire « en cours ». */
  streaming: boolean
  /**
   * Ce tour est un **résumé de compaction** : le serveur a remplacé le contexte par ce texte, il n'a pas
   * été écrit pour être lu dans le fil. Affiché en clair, c'est un pavé sans interlocuteur qui noie la
   * conversation (relevé du 2026-11-08) ; le rendu le tient donc fermé jusqu'à ce qu'on l'ouvre.
   *
   * Facultatif : absent vaut « tour ordinaire ». Un tour n'a pas à porter ce champ pour exister.
   */
  compaction?: boolean
  /**
   * Le tour a **échoué** : le texte lisible de l'échec serveur (`error.data.message`, puis
   * `error.message`, puis le nom de l'erreur). Absent quand le tour n'a pas d'échec.
   *
   * Il existe parce qu'un échec de fournisseur revient avec `parts: []` : sans ce champ, la projection
   * écartait le message et le fil s'arrêtait sur le prompt de l'utilisateur, indéfiniment (relevé du
   * 2026-11-11 sur une session réelle, `APIError` / « insufficient credits »).
   */
  error?: string
  /**
   * Le tour a été **coupé par un abandon** (D-0019), lu sur le message et non sur un signal local.
   *
   * L'interruption posée par le geste (`ChatState.interruptedAt`) disparaît au rechargement : elle vit
   * dans l'état de session, pas dans l'historique. Le seul fait qui survive est l'erreur du message
   * lui-même (`MessageAbortedError`, « stopped by the operator »). Sans ce champ, un tour abandonné se
   * relisait comme un tour ordinaire et la ligne terminalisée revenait `done` après un refetch.
   */
  aborted?: boolean
}

/** Une chose qui s'est passée dans un tour, dans l'ordre du serveur. */
export type TurnEntry =
  | { kind: "reasoning"; block: ReasoningBlock }
  | { kind: "step"; step: StepView }
  | { kind: "text"; text: string }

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
  /** Le message du serveur qui porte ce bloc — voir `StepView.messageID`. */
  messageID?: string
}

/**
 * Le texte d'un échec, dans l'ordre où l'information est la plus utile à lire : le message détaillé que
 * le serveur joint (`data.message`), puis le message brut, puis le nom de l'erreur. Un échec sans aucun
 * de ces textes vaut « rien à montrer » — une ligne vide se lirait comme un défaut de rendu.
 */
export function errorText(error: StreamError | undefined): string | undefined {
  if (!error) return undefined
  const value = (error.data?.message ?? error.message ?? error.name)?.trim()
  return value && value.length > 0 ? value : undefined
}

/**
 * L'erreur du message est-elle un **abandon** ? (D-0019)
 *
 * Le serveur écrit l'abandon sur le message (`MessageAbortedError`, « stopped by the operator »), et
 * c'est la seule trace qui survive à un rechargement. Une erreur générique — fournisseur, crédits —
 * reste une erreur : elle s'affiche, elle ne se lit pas comme un arrêt volontaire.
 */
export function isAborted(error: StreamError | undefined): boolean {
  if (!error) return false
  if (error.name === "MessageAbortedError") return true
  const text = `${error.message ?? ""}\n${error.data?.message ?? ""}`.toLowerCase()
  return text.includes("stopped by the operator")
}

function elapsed(step: StepPart, now: number): number | undefined {
  if (step.startedAt === undefined) return undefined
  return Math.max(0, (step.endedAt ?? now) - step.startedAt)
}

/** Le dernier message du fil qui porte ce rôle. */
function lastOf(messages: readonly StreamMessage[], role: "user" | "assistant"): StreamMessage | undefined {
  return [...messages].reverse().find((message) => message.role === role)
}

/** La première borne serveur d'un message quand `created` manque : le départ de son premier pas. */
function firstStepStart(message: StreamMessage): number | undefined {
  const step = message.parts.find((part) => part.kind === "step" && part.startedAt !== undefined)
  return step?.kind === "step" ? step.startedAt : undefined
}

/** L'index du dernier message portant ce rôle, `-1` s'il n'y en a aucun. */
function lastIndexOf(messages: readonly StreamMessage[], role: "user" | "assistant"): number {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    if (messages[index].role === role) return index
  }
  return -1
}

/** Les réponses postérieures à la dernière demande : le tour en cours, et lui seul. */
function answersToLastRequest(messages: readonly StreamMessage[]): StreamMessage[] {
  return messages.slice(lastIndexOf(messages, "user") + 1).filter((message) => message.role === "assistant")
}

/**
 * Le début du **tour en cours** (D-0035, précisé par D-0036) — la seule horloge de la ligne d'état.
 *
 * L'ancre est le **premier** message assistant postérieur à la dernière demande utilisateur, `startedAt`
 * de son premier pas prenant le relais si `created` manque ; à défaut la demande elle-même ; à défaut
 * rien. Le serveur crée **un assistant par itération** (`prompt.ts:2091-2106`), donc prendre le dernier
 * assistant ouvert faisait repartir la durée à chaque itération (`F-V35-3`) alors qu'un tour n'a qu'un
 * début. Le premier assistant du tour est stable, quel que soit le nombre d'itérations.
 *
 * Le front `busy` n'entre pas dans le calcul, et c'est le correctif de D-0035 : il bat plus vite que le
 * tour (statut de flux + sondage, `activity.ts:20`), donc s'en servir comme plancher faisait reculer la
 * durée (`42m 09s → 2s`) et repartait de la date d'un tour antérieur (`40m 53s` au départ d'un run
 * neuf, mesurés en QA le 2026-11-23). Une date de tour antérieur n'est **jamais** reprise comme début
 * du tour courant : c'est précisément la durée qui n'a pas commencé.
 */
export function turnStartedAt(messages: readonly StreamMessage[]): number | undefined {
  const first = answersToLastRequest(messages)[0]
  if (first) return first.created ?? firstStepStart(first)
  return lastOf(messages, "user")?.created
}

/**
 * Le tour est-il **en cours** ? (D-0035, précisé par D-0036)
 *
 * Oui tant qu'une réponse du tour en cours n'a pas `completed` — y compris pendant un run d'outil, où
 * aucune réponse n'est encore écrite (`F-QA-23` : la ligne restait vide) — ou tant que le dernier
 * message est un envoi utilisateur sans réponse (envoi optimiste, `AC-4`).
 *
 * Une réponse **finie** ferme le tour : la ligne disparaît alors même si un `busy` tardif traîne encore
 * (`F-QA-21`). Plusieurs réponses appartiennent au même tour (une par itération, `prompt.ts:2091`) :
 * c'est donc « une réponse non finie » qui compte, pas seulement la dernière. Pure, sans horloge : le
 * fait vient du fil, pas du temps.
 */
export function turnInProgress(messages: readonly StreamMessage[]): boolean {
  const last = messages[messages.length - 1]
  if (!last) return false
  if (answersToLastRequest(messages).some((message) => message.completed === undefined)) return true
  return last.role === "user"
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

    /**
     * La séquence, dans l'ordre du serveur. Un seul parcours : c'est ce qui garantit que l'ordre
     * affiché est celui qui s'est produit, et non celui de trois listes recomposées à la fin.
     *
     * Le raisonnement est **mesuré**, pas seulement compté : le serveur borne chaque bloc
     * (`part.time.start` / `end`) et un bloc sans `end` est en cours. Chaque partie produit son
     * propre bloc — jamais un `join`, qui faisait disparaître les cinq sixièmes des raisonnements
     * d'une session réelle (mesuré le 2026-11-08 : 3 079 parties, 460 blocs rendus).
     */
    const entries: TurnEntry[] = []
    for (const part of message.parts) {
      if (part.kind === "step") {
        entries.push({ kind: "step", step: { ...part, messageID: message.id, elapsedMs: elapsed(part, now) } })
        continue
      }
      if (part.kind === "reasoning") {
        /**
         * Le texte n'est **pas trimé** et une partie vide est **conservée** (correctif du 2026-11-08).
         *
         * Le trim à chaque projection cassait le stream : `"Bonjour le mo"` devenait `"Bonjour le mo"`
         * à chaque delta et le bloc ne pouvait pas grandir mot à mot. Et écarter une partie vide la
         * rendait invisible jusqu'à son `part.updated` final — le bloc de raisonnement apparaissait donc
         * complet, jamais streamé.
         */
        entries.push({
          kind: "reasoning",
          block: {
            id: part.id,
            messageID: message.id,
            text: part.text,
            ms:
              part.startedAt === undefined
                ? undefined
                : Math.max(0, (part.endedAt ?? now) - part.startedAt),
            streaming: part.startedAt !== undefined && part.endedAt === undefined,
          },
        })
        continue
      }
      if (part.kind === "text" && !part.synthetic && !part.ignored) {
        const value = part.text.trim()
        if (value.length > 0) entries.push({ kind: "text", text: value })
      }
    }

    /** Le texte de l'échec, s'il y en a un : il survit à l'absence de toute partie. */
    const failure = errorText(message.error)
    /** L'abandon, lu sur le message : la seule trace qui survive à un rechargement (D-0019). */
    const aborted = isAborted(message.error)

    // Un tour vide n'informe de rien ; un tour qui ne porte que du raisonnement, si — c'est le moment
    // où l'agent réfléchit avant d'agir. Un tour qui porte un **échec** en informe aussi, même sans une
    // seule partie : c'est le cas d'un refus de fournisseur, et le jeter laissait le fil muet.
    if (entries.length === 0 && !failure) continue

    /**
     * Une reponse d'assistant occupe **plusieurs messages** du serveur : chaque appel au modele produit
     * un message, avec sa propre date de fin. Projeter un tour par message faisait apparaitre le pied de
     * tour (copie / heure) entre deux messages d'une meme reponse — donc au milieu du fil (constat du
     * 2026-11-11, capture a l'appui). Le tour est la **reponse**, pas le message : les messages
     * consecutifs d'assistant sont fusionnes dans le tour precedent.
     *
     * La fusion garde l'identite du premier message dans id : <For> et euseTurns comparent par
     * reference, et changer d identifiant a chaque appel reconstruirait le tour a chaque evenement.
     */
    const previous = out[out.length - 1]
    const mergeable =
      message.role === "assistant" &&
      previous !== undefined &&
      previous.role === "assistant" &&
      previous.compaction !== true &&
      message.compaction !== true

    if (mergeable && previous) {
      const joined = previous.text.length > 0 && text.length > 0 ? `${previous.text}
\n\n
${text}` : previous.text || text
      previous.text = joined
      previous.entries = [...previous.entries, ...entries]
      previous.streaming =
        previous.streaming ||
        entries.some(
          (entry) => entry.kind === "step" && (entry.step.state === "running" || entry.step.state === "pending"),
        )
      previous.done = message.completed !== undefined
      if (failure) previous.error = failure
      /**
       * L'abandon est **collant** comme l'échec : si un message de la réponse a été coupé, le tour
       * entier l'est. `interruptedAt` ne dit qu'un identifiant ; un tour fusionné en porte plusieurs.
       */
      previous.aborted = previous.aborted === true || aborted
      continue
    }

    out.push({
      id: message.id,
      role: message.role,
      text,
      entries,
      at: message.created ?? 0,
      streaming: entries.some(
        (entry) =>
          entry.kind === "step" && (entry.step.state === "running" || entry.step.state === "pending"),
      ),
      compaction: message.compaction === true,
      error: failure,
      aborted: aborted || undefined,
      done: message.completed !== undefined,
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

/**
 * Rend `next` en **réutilisant les objets** de `previous` quand le tour est inchangé.
 *
 * Défaut mesuré le 2026-11-08, à l'origine du clignotement du fil : `<For>` compare les éléments par
 * **identité**. `threadTurns` fabriquait un tableau neuf d'objets neufs à chaque événement du flux,
 * donc `<For>` considérait les 755 tours comme nouveaux et **retirait puis recréait les 755 lignes** —
 * mesuré : 755 ajouts et 755 retraits en 16 secondes, pour 15 changements de texte. L'écran entier
 * repeignait à chaque token, et tout ce qui vit dans un tour (plis ouverts, sélection, défilement
 * interne) était perdu au passage.
 *
 * Avec le partage de structure, un tour garde son objet — donc son nœud DOM — tant que son contenu ne
 * change pas : seule la ligne en cours est recréée. C'est la condition pour qu'un fondu d'apparition
 * ait un sens : il ne peut se jouer sur ce qui vient réellement d'arriver.
 */
export function reuseTurns(
  previous: readonly ThreadTurn[],
  next: readonly ThreadTurn[],
): ThreadTurn[] {
  if (previous.length === 0) return next.slice()
  // Index par identité de tour : la liste peut changer de longueur ou d'ordre entre deux projections.
  const known = new Map<string, ThreadTurn>()
  for (const turn of previous) known.set(turn.id, turn)
  return next.map((turn) => {
    const before = known.get(turn.id)
    return before && sameTurn(before, turn) ? before : turn
  })
}

function sameTurn(a: ThreadTurn, b: ThreadTurn): boolean {
  return (
    a.id === b.id &&
    a.role === b.role &&
    a.text === b.text &&
    a.at === b.at &&
    a.streaming === b.streaming &&
    a.compaction === b.compaction &&
    // Un tour qui reçoit son échec après coup doit re-rendre : sans cette comparaison, le fil gardait
    // la version sans erreur et l'explication n'apparaissait qu'au rechargement.
    a.error === b.error &&
    // L'abandon change ce qui s'affiche (`Stopped`, pas de pied de tour) : deux projections qui ne
    // diffèrent que par lui ne montrent pas la même chose.
    a.aborted === b.aborted &&
    a.entries.length === b.entries.length &&
    a.entries.every((entry, index) => sameEntry(entry, b.entries[index]))
  )
}

/** L'égalité porte sur le contenu **et** sur l'état : une entrée qui finit doit re-rendre. */
function sameEntry(a: TurnEntry, b: TurnEntry): boolean {
  if (a.kind === "reasoning" && b.kind === "reasoning") return sameReasoning(a.block, b.block)
  if (a.kind === "step" && b.kind === "step") return sameStep(a.step, b.step)
  if (a.kind === "text" && b.kind === "text") return a.text === b.text
  return false
}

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