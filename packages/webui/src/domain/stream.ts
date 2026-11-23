/**
 * L'état d'un fil vivant — **pur**, sans Solid ni DOM (ADR-016).
 *
 * Ce fichier fait une seule chose : réduire un événement du serveur en un état affichable. Il est
 * pur pour deux raisons mesurables : il se teste sans navigateur, et il ne dépend d'aucune
 * réactivité, donc un événement qui arrive pendant un rendu ne peut pas produire de boucle.
 *
 * Les formes viennent du serveur, pas d'une supposition — `session/message-v2.ts:684-739`,
 * `session/status.ts:34-48`, `permission/index.ts:41-84`, `question/index.ts:58-93`. Le contrat est
 * vérifié à la frontière (`toStreamEvent`) et **tout le reste est ignoré** : un flux qui laisse entrer
 * des formes inconnues casse le rendu à la première version du serveur qui change.
 */

import { inputAdditions, stepMeta, type StepMeta } from "./step-meta"

export type StepState = "pending" | "running" | "executed" | "failed"

/**
 * Ajoute le compte de lignes déduit de l'entrée quand le serveur n'en donne pas.
 *
 * `edit` envoie `filediff.additions` ; `write` n'envoie rien de tel — mais son contenu est dans
 * l'entrée (voir `inputAdditions`). Le compteur du serveur garde la priorité : il est mesuré, celui-ci
 * est déduit, et une déduction ne doit jamais écraser une mesure.
 */
function withAdditions(meta: StepMeta | undefined, additions: number | undefined): StepMeta | undefined {
  if (additions === undefined) return meta
  return { ...(meta ?? {}), additions: meta?.additions ?? additions }
}

/** Un appel d'outil : la seule chose du fil qui ait des états — c'est une exécution, pas un texte. */
export type StepPart = {
  kind: "step"
  id: string
  callID: string
  tool: string
  state: StepState
  title: string
  /**
   * Ce qui a été **demandé** à l'outil, résumé en une ligne (`npm test`, un chemin, un motif). La forme
   * brute (`{command: "npm test"}`) se lit comme un objet, pas comme un ordre : elle n'aide personne.
   */
  input?: string
  /**
   * Ce que l'outil a **rendu** — ou son erreur. Distinct de l'entrée par construction : c'est la
   * demande de l'utilisateur (`docs/web-ui/STREAM-CONTENU.md` §3.1), et un seul champ pour les deux
   * rendait un `edit` et un `bash` interchangeables à l'écran.
   */
  output?: string
  /**
   * Les compteurs réels du domaine (`domain/step-meta.ts`) : `exit` d'un `bash`, `count` d'un `glob`,
   * `loaded` d'un `read`, `exists` d'un `write`, `actions`/`failed` d'un `inspect_batch`. Sans eux,
   * chaque sortie ne pouvait se rendre que comme du texte — c'est-à-dire de la même façon pour tous
   * les domaines (`docs/web-ui/IDENTITE-SORTIES-OUTILS.md`).
   */
  meta?: StepMeta
  startedAt?: number
  endedAt?: number
}

export type TextPart = {
  kind: "text"
  id: string
  text: string
  /** Le serveur a fabriqué ce texte (injections de contexte, rapport de gardes) : il n a pas ete ecrit
      par l utilisateur. Mesure du 2026-11-07 : ces parts portent `synthetic: true` et `ignored: true`. */
  synthetic?: boolean
  /** Le serveur demande de ne pas l afficher comme contenu : meme sort que `synthetic`. */
  ignored?: boolean
}

/**
 * Le brouillon du modèle. **Utile, mais jamais au repos** : il explique parfois une impasse, et il
 * double la longueur du fil quand il est ouvert. Il n'entre donc dans l'état que pour être replié.
 */
export type ReasoningPart = {
  kind: "reasoning"
  id: string
  text: string
  /**
   * Bornes réelles du bloc, telles que le serveur les envoie (`part.time`, mesuré le 2026-11-07 :
   * `{"start":1793979308512,"end":1793979312351}`). Sans elles, le raisonnement ne pouvait afficher
   * ni état ni durée — il n'était qu'un nombre de caractères.
   */
  startedAt?: number
  endedAt?: number
}

export type ThreadPart = TextPart | StepPart | ReasoningPart

export type StreamMessage = {
  id: string
  role: "user" | "assistant"
  created?: number
  /** Fin du tour (`info.time.completed`). Absent tant que le tour n'est pas fini. */
  completed?: number
  /**
   * Les compteurs **produits** par le tour (`info.tokens`) : sortie et raisonnement, plus le contexte
   * du tour (`input`, `cache`) quand le serveur le donne. `domain/subagents.ts#contextTokens` lit le
   * contexte ; le pied de tour ne lit que la production.
   */
  tokens?: StreamTokens
  /**
   * Message de **compaction** : le serveur le marque `summary: true` sur son `info` (`message-v2.ts`).
   * Son texte est un résumé interne du contexte, pas une réponse au fil — affiché en clair, il noie la
   * conversation sous un pavé sans locuteur (relevé du 2026-11-08).
   */
  /** L'échec du tour, s'il y en a un : la projection en fait une ligne visible dans le fil. */
  error?: StreamError
  /**
   * L'agent et le modèle **réellement employés** pour ce message (`info.agent`, `info.model`).
   *
   * C'est ce qu'un compositeur de session doit afficher : sans ces deux champs, il ne pouvait montrer
   * que les valeurs par défaut du serveur, donc annoncer un modèle que la session n'a jamais employé
   * (constaté le 2026-11-11).
   */
  agent?: string
  model?: { providerID: string; modelID: string; variant?: string }
  compaction?: boolean
  parts: ThreadPart[]
}

/**
 * L'échec qu'un message porte sur son `info` (`{ name, message, data: { message } }`).
 *
 * Relevé le 2026-11-11 sur une session réelle : un message assistant arrivé avec `parts: []` et
 * `info.error = { name: "APIError", data: { message: "You have insufficient credits…" } }`. Ce champ
 * n'était pas projeté, donc la projection n'avait **rien** à montrer de ce message et le fil s'arrêtait
 * sur le prompt de l'utilisateur, indéfiniment — une absence qui se lit comme une interface cassée.
 */
export type StreamError = {
  name?: string
  message?: string
  data?: { message?: string }
}

/** Les jetons d'un tour. Lus dans `info.tokens`, jamais devinés depuis le texte. */
export type StreamTokens = {
  /** Jetons de réponse visibles. */
  output: number
  /** Jetons de raisonnement : produits eux aussi, donc comptés dans le débit. */
  reasoning: number
  /**
   * Le **contexte** du tour, quand le serveur le donne : ce qui est entré dans la fenêtre. Distinct de
   * la production — `D-0027` interdit de présenter l'un comme l'autre. Absent = non dérivable.
   */
  input?: number
  /** Contexte relu depuis le cache fournisseur (`cache.read`). */
  cacheRead?: number
  /** Contexte écrit dans le cache fournisseur (`cache.write`). */
  cacheWrite?: number
}

/**
 * Projette `info.tokens` — la même forme côté REST et côté flux (`message-v2.ts`).
 *
 * Un tour sans compteur n'affiche pas de débit : mieux vaut rien qu'un zéro qui se lirait comme une
 * mesure. Les champs sont indépendants, un serveur peut n'en donner qu'un — y compris `input` seul,
 * que le volume de contexte utilise même quand aucune sortie n'a encore été produite.
 */
export function streamTokens(raw: unknown): StreamTokens | undefined {
  if (typeof raw !== "object" || raw === null) return undefined
  const tokens = raw as { output?: unknown; reasoning?: unknown; input?: unknown; cache?: unknown }
  const cache = typeof tokens.cache === "object" && tokens.cache !== null ? (tokens.cache as Record<string, unknown>) : {}
  const count = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : undefined)
  const output = count(tokens.output) ?? 0
  const reasoning = count(tokens.reasoning) ?? 0
  const input = count(tokens.input)
  const cacheRead = count(cache.read)
  const cacheWrite = count(cache.write)
  if (output === 0 && reasoning === 0 && input === undefined && cacheRead === undefined && cacheWrite === undefined) {
    return undefined
  }
  return {
    output,
    reasoning,
    ...(input === undefined ? {} : { input }),
    ...(cacheRead === undefined ? {} : { cacheRead }),
    ...(cacheWrite === undefined ? {} : { cacheWrite }),
  }
}

export type ChatStatus = "idle" | "busy" | "retry"

export type PermissionRequest = {
  id: string
  sessionID: string
  permission: string
  patterns: string[]
  always: string[]
}

export type QuestionOption = { label: string; description?: string }

export type QuestionInfo = {
  question: string
  header?: string
  options: QuestionOption[]
  multiple: boolean
  /** L'agent autorise-t-il une réponse libre ? (TUI : custom !== false.) Absent vaut « oui ». */
  custom?: boolean
}

export type QuestionRequest = { id: string; sessionID: string; questions: QuestionInfo[] }

/**
 * Le point de reprise d'une session, réduit à ce que l'écran manipule.
 *
 * Le serveur range plus que ça dans `Session.revert` (`session/session.ts:202` :
 * `{ messageID, partID?, snapshot?, diff? }`). `snapshot` et `diff` décrivent des **fichiers**, pas un
 * point dans le fil : ils restent côté serveur, et l'écran n'a rien à en décider.
 */
export type RevertPoint = { messageID: string; partID?: string }

export type ChatState = {
  sessionId: string
  order: string[]
  messages: Record<string, StreamMessage>
  status: ChatStatus
  /** Message de la reprise automatique du serveur (`status.type === "retry"`). */
  retry?: string
  /**
   * Le marqueur de reprise posé par un `revert` réussi (`transport/revert.ts`).
   *
   * Il ne supprime rien : le serveur écrit un marqueur et le fil garde ses messages
   * (`docs/context/revert-api.md` F19–F27). Ce champ dit **où** se situe la frontière, et c'est le
   * rendu qui décide de la marquer.
   */
  revert?: RevertPoint
  /**
   * Le **message assistant interrompu**, posé localement après un `abort` réussi.
   *
   * Signal local par décision, pas par commodité : le serveur écrit bien `info.error` avec
   * `aborted: true` (`session/prompt.ts:2204`), mais `streamError` ne conserve pas ce drapeau
   * (`domain/stream.ts#streamError` ne projette que `name`/`message`/`data.message`). Le relire après
   * rechargement n'est donc pas établi, et un marqueur d'interruption déduit d'une forme non vérifiée
   * serait une supposition affichée comme un fait.
   */
  interruptedAt?: string
  connected: boolean
  permissions: PermissionRequest[]
  questions: QuestionRequest[]
}

export function emptyChatState(sessionId: string): ChatState {
  return {
    sessionId,
    order: [],
    messages: {},
    status: "idle",
    connected: false,
    permissions: [],
    questions: [],
  }
}

/** Une valeur absente, vide ou faite d'espaces vaut « pas de valeur » : elle ne désigne rien. */
function identity(value: string | undefined): string | undefined {
  const clean = value?.trim()
  return clean && clean.length > 0 ? clean : undefined
}

function samePoint(a: RevertPoint | undefined, b: RevertPoint | undefined): boolean {
  if (a === b) return true
  if (!a || !b) return false
  return a.messageID === b.messageID && a.partID === b.partID
}

/**
 * Pose (ou efface, sans argument) le marqueur de reprise. Rend un **nouvel** état : l'ancien n'est
 * jamais muté, et l'état identique est rendu tel quel pour qu'un rendu ne se recalcule pas.
 */
export function withRevert(state: ChatState, point?: RevertPoint): ChatState {
  const messageID = identity(point?.messageID)
  const partID = identity(point?.partID)
  const next: RevertPoint | undefined = messageID === undefined ? undefined : partID ? { messageID, partID } : { messageID }
  if (samePoint(state.revert, next)) return state
  return { ...state, revert: next }
}

/**
 * Pose (ou efface, sans argument) le message assistant interrompu. Même contrat que `withRevert` :
 * état neuf, jamais de mutation, et une valeur vide ne désigne rien.
 */
export function withInterrupted(state: ChatState, messageID?: string): ChatState {
  const next = identity(messageID)
  if (state.interruptedAt === next) return state
  return { ...state, interruptedAt: next }
}

/* ------------------------------------------------------------------ */
/* Frontière : forme brute → événement normalisé                       */
/* ------------------------------------------------------------------ */

export type StreamEvent =
  | { type: "connection"; connected: boolean }
  | { type: "message"; sessionID: string; id: string; role: "user" | "assistant"; created?: number; completed?: number; tokens?: StreamTokens; compaction?: boolean; error?: StreamError }
  | { type: "part"; sessionID: string; messageID: string; part: ThreadPart }
  | { type: "delta"; sessionID: string; messageID: string; partID: string; delta: string }
  | { type: "part-removed"; sessionID: string; messageID: string; partID: string }
  | { type: "message-removed"; sessionID: string; messageID: string }
  | { type: "status"; sessionID: string; status: ChatStatus; detail?: string }
  | { type: "permission-added"; request: PermissionRequest }
  | { type: "permission-cleared"; sessionID: string; requestID: string }
  | { type: "question-added"; request: QuestionRequest }
  | { type: "question-cleared"; sessionID: string; requestID: string }
  | { type: "ignored" }

const IGNORED: StreamEvent = { type: "ignored" }

function record(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : undefined
}

/**
 * Normalise l'échec porté par `info.error`. Un échec sans aucun texte n'est pas retenu : il n'y aurait
 * rien à lire, et une ligne vide serait indistinguable d'un défaut de rendu.
 */
export function streamError(raw: unknown): StreamError | undefined {
  const value = record(raw)
  if (!value) return undefined
  const data = record(value.data)
  const name = text(value.name)
  const message = text(value.message)
  const inner = text(data?.message)
  if (!name && !message && !inner) return undefined
  return { name, message, data: inner === undefined ? undefined : { message: inner } }
}

function text(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === "string") : []
}

/** `completed` du serveur se lit « executed » à l'écran : c'est le passé de l'exécution, pas son état. */
export function stepState(status: unknown): StepState {
  if (status === "pending") return "pending"
  if (status === "running") return "running"
  if (status === "completed") return "executed"
  if (status === "error") return "failed"
  return "pending"
}

/**
 * Le résumé d'entrée d'un outil : **une** ligne utile, par famille.
 *
 * L'ordre des clés est l'ordre de pertinence, pas l'ordre alphabétique : ce qui décide de lire la
 * sortie est `command` pour un shell, `filePath` pour une lecture, `pattern` pour une recherche.
 * Un outil inconnu retombe sur le premier champ texte de son entrée, puis sur ses clés — jamais sur
 * `JSON.stringify` entier, qui remplit la ligne pour ne rien dire.
 */
export function summarizeInput(tool: string, input: unknown): string | undefined {
  const value = record(input)
  if (!value) return undefined

  const pick = (keys: readonly string[]): string | undefined => {
    for (const key of keys) {
      const candidate = value[key]
      if (typeof candidate === "string" && candidate.trim().length > 0) return candidate.trim()
      if (Array.isArray(candidate) && candidate.length > 0) return candidate.filter((entry) => typeof entry === "string").join(" ")
    }
    return undefined
  }

  const summary =
    pick(["command", "filePath", "path", "pattern", "url", "query", "description", "prompt"]) ??
    pick(Object.keys(value).sort())

  if (!summary) return undefined
  return summary.length > 160 ? `${summary.slice(0, 157)}…` : summary
}

/**
 * Une partie brute → une partie affichable, ou rien.
 *
 * Ce qui n'entre pas, et pourquoi c'est une décision (`docs/web-ui/STREAM-CONTENU.md` §2.2) :
 * `step-start`/`step-finish` (comptabilité), `snapshot`, `compaction`, `resource`, `symbol`, `agent` et
 * `subtask` (mécanique interne), `patch` (déjà dans la sortie de l'éditeur), `retry` (l'état du fil
 * le dit mieux).
 *
 * `reasoning` **entre**, mais pour être replié : c'est le seul endroit où l'on peut vérifier qu'un
 * agent n'a pas inventé une contrainte, et il ne coûte rien tant qu'il est fermé.
 */
export function toPart(raw: unknown, sessionID: string, messageID: string): ThreadPart | undefined {
  const part = record(raw)
  if (!part) return undefined
  const id = text(part.id) ?? ""
  if (id.length === 0) return undefined

  if (part.type === "text") {
    return {
      kind: "text",
      id,
      text: text(part.text) ?? "",
      synthetic: part.synthetic === true,
      ignored: part.ignored === true,
    }
  }

  if (part.type === "reasoning") {
    const value = text(part.text) ?? ""
    const time = record(part.time) ?? {}
    /**
     * Une partie de raisonnement **vide est gardée** (correctif du 2026-11-08).
     *
     * Le serveur la crée vide à `reasoning-start`, puis la remplit par `updatePartDelta`
     * (`processor.ts:472`). La rejeter ici laissait les deltas sans cible : chaque delta était jeté, et
     * la partie n'apparaissait qu'à son `part.updated` final — d'où le bloc « reasoning thought 5s »
     * qui surgissait complet, sans avoir streamé les 5 secondes.
     */
    return {
      kind: "reasoning",
      id,
      text: value,
      startedAt: typeof time.start === "number" ? time.start : undefined,
      endedAt: typeof time.end === "number" ? time.end : undefined,
    }
  }

  if (part.type !== "tool") return undefined

  const state = record(part.state) ?? {}
  const time = record(state.time) ?? {}
  const tool = text(part.tool) ?? "tool"
  return {
    kind: "step",
    id,
    callID: text(part.callID) ?? id,
    tool,
    state: stepState(state.status),
    title: text(state.title) ?? tool,
    input: summarizeInput(tool, state.input),
    // La sortie n'existe qu'une fois l'exécution finie ; l'erreur prend sa place quand elle a échoué.
    output: text(state.output) ?? text(state.error),
    meta: withAdditions(stepMeta(state.metadata), inputAdditions(tool, state.input)),
    startedAt: typeof time.start === "number" ? time.start : undefined,
    endedAt: typeof time.end === "number" ? time.end : undefined,
    // `sessionID`/`messageID` ne sont pas stockés sur la partie : la réduction les reçoit de l'événement,
    // et les garder ici en double créerait deux vérités pour une même donnée.
  }
}

export function narrowPermission(raw: unknown): PermissionRequest | undefined {
  const value = record(raw)
  if (!value) return undefined
  const id = text(value.id)
  const sessionID = text(value.sessionID)
  if (!id || !sessionID) return undefined
  return {
    id,
    sessionID,
    permission: text(value.permission) ?? "permission",
    patterns: strings(value.patterns),
    always: strings(value.always),
  }
}

export function narrowQuestion(raw: unknown): QuestionRequest | undefined {
  const value = record(raw)
  if (!value) return undefined
  const id = text(value.id)
  const sessionID = text(value.sessionID)
  if (!id || !sessionID) return undefined
  const questions = Array.isArray(value.questions) ? value.questions : []
  return {
    id,
    sessionID,
    questions: questions.flatMap((entry) => {
      const question = record(entry)
      const asked = text(question?.question)
      if (!question || !asked) return []
      const options = Array.isArray(question.options) ? question.options : []
      return [
        {
          question: asked,
          header: text(question.header),
          multiple: question.multiple === true,
          // Une question sans custom explicite accepte une réponse libre : c'est la règle du TUI.
          custom: question.custom !== false,
          options: options.flatMap((option) => {
            const value = record(option)
            const label = text(value?.label)
            return !value || !label ? [] : [{ label, description: text(value.description) }]
          }),
        },
      ]
    }),
  }
}

/** Normalise un message (`data: {...}` du flux) en événement. Tout le reste devient `ignored`. */
export function toStreamEvent(raw: unknown): StreamEvent {
  const envelope = record(raw)
  if (!envelope) return IGNORED
  /**
   * `GET /global/event` **enveloppe** l'événement : `{ directory, project, payload: { id, type,
   * properties } }`.
   *
   * Mesuré le 2026-11-08 : sans ce dépliage, la page recevait 131 messages en 12 secondes et les
   * rejetait **tous** (`IGNORED`), parce que `type` n'est pas à la racine. Le symptôme côté écran est
   * exactement celui qu'on a mis une session à croire impossible : on envoie un prompt, rien ne bouge,
   * et après rechargement l'agent a travaillé — le REST rattrape ce que le flux n'a jamais livré.
   *
   * Les deux formes sont acceptées : `/event` (plat) et `/global/event` (enveloppé), pour qu'un
   * renommage de route ne rende pas le fil muet en silence.
   */
  const inner = record(envelope.payload)
  const event = inner && text(inner.type) ? inner : envelope
  const type = text(event.type)
  if (!type) return IGNORED

  if (type === "server.connected") return { type: "connection", connected: true }
  if (type === "server.heartbeat") return IGNORED

  const properties = record(event.properties) ?? {}

  switch (type) {
    case "message.updated": {
      const info = record(properties.info)
      const id = text(info?.id)
      const sessionID = text(properties.sessionID)
      if (!info || !id || !sessionID) return IGNORED
      const time = record(info.time)
      return {
        type: "message",
        sessionID,
        id,
        role: info.role === "user" ? "user" : "assistant",
        created: typeof time?.created === "number" ? time.created : undefined,
        // `time.completed` date la fin du tour : c'est la seule source de durée, et donc du débit
        // affiché en pied de tour. Le flux le porte, l'historique aussi — même forme.
        completed: typeof time?.completed === "number" ? time.completed : undefined,
        tokens: streamTokens(info.tokens),
        compaction: info.summary === true,
        error: streamError(info.error),
      }
    }

    case "message.part.updated": {
      const sessionID = text(properties.sessionID)
      const raw = record(properties.part)
      const messageID = text(raw?.messageID)
      if (!sessionID || !raw || !messageID) return IGNORED
      const part = toPart(raw, sessionID, messageID)
      return part ? { type: "part", sessionID, messageID, part } : IGNORED
    }

    case "message.part.delta": {
      const sessionID = text(properties.sessionID)
      const messageID = text(properties.messageID)
      const partID = text(properties.partID)
      const delta = text(properties.delta)
      if (!sessionID || !messageID || !partID || delta === undefined) return IGNORED
      return { type: "delta", sessionID, messageID, partID, delta }
    }

    case "message.part.removed": {
      const sessionID = text(properties.sessionID)
      const messageID = text(properties.messageID)
      const partID = text(properties.partID)
      if (!sessionID || !messageID || !partID) return IGNORED
      return { type: "part-removed", sessionID, messageID, partID }
    }

    case "message.removed": {
      const sessionID = text(properties.sessionID)
      const messageID = text(properties.messageID)
      if (!sessionID || !messageID) return IGNORED
      return { type: "message-removed", sessionID, messageID }
    }

    case "session.status": {
      const sessionID = text(properties.sessionID)
      const status = record(properties.status)
      if (!sessionID) return IGNORED
      const kind = status?.type
      if (kind !== "idle" && kind !== "busy" && kind !== "retry") return IGNORED
      return { type: "status", sessionID, status: kind, detail: text(status?.message) }
    }

    case "session.idle": {
      const sessionID = text(properties.sessionID)
      return sessionID ? { type: "status", sessionID, status: "idle" } : IGNORED
    }

    case "permission.asked": {
      const request = narrowPermission(properties)
      return request ? { type: "permission-added", request } : IGNORED
    }

    case "permission.replied": {
      const sessionID = text(properties.sessionID)
      const requestID = text(properties.requestID)
      return sessionID && requestID ? { type: "permission-cleared", sessionID, requestID } : IGNORED
    }

    case "question.asked": {
      const request = narrowQuestion(properties)
      return request ? { type: "question-added", request } : IGNORED
    }

    case "question.replied":
    case "question.rejected": {
      const sessionID = text(properties.sessionID)
      const requestID = text(properties.requestID)
      return sessionID && requestID ? { type: "question-cleared", sessionID, requestID } : IGNORED
    }

    default:
      return IGNORED
  }
}

/* ------------------------------------------------------------------ */
/* Réduction                                                          */
/* ------------------------------------------------------------------ */

function touch(state: ChatState, messageID: string): ChatState {
  if (state.order.includes(messageID)) return state
  return { ...state, order: [...state.order, messageID] }
}

function putMessage(state: ChatState, message: StreamMessage): ChatState {
  const next = touch(state, message.id)
  const existing = next.messages[message.id]
  return {
    ...next,
    messages: {
      ...next.messages,
      [message.id]: {
        id: message.id,
        role: message.role,
        created: message.created ?? existing?.created,
        parts: existing?.parts ?? message.parts,
        /**
         * L'échec est **collant** : `message.updated` repasse après l'échec pour dater la fin du tour
         * (`time.completed`) sans forcément reporter `error`. L'écraser ferait disparaître l'explication
         * de l'écran au moment où elle devient utile.
         */
        error: message.error ?? existing?.error,
        /**
         * L'agent et le modèle employés sont **collants** comme l'erreur, et pour la même raison : seul
         * l'historique les porte (`info.agent`, `info.model`), le flux ne les envoie pas. Ce message
         * reconstruisait l'objet avec cinq champs seulement, donc tout ce que la projection apportait
         * mourait ici — le compositeur retombait sur les valeurs par défaut du serveur (constaté le
         * 2026-11-11 : session en `opencode-go/deepseek-v4.1-flash` + `high`, pastille
         * « Command Code GOAT · DeepSeek V4.1 Flash »).
         */
        agent: message.agent ?? existing?.agent,
        model: message.model ?? existing?.model,
        // La fin du tour et les jetons produits sont **collants** eux aussi : l'historique les porte,
        // et un `message.updated` tardif qui les omettrait effacerait le débit déjà affiché.
        completed: message.completed ?? existing?.completed,
        tokens: message.tokens ?? existing?.tokens,
        /**
         * Le marqueur de **compaction** était le dernier champ jeté par cette reconstruction : l'écran
         * ne pouvait donc pas replier un tour de résumé (`Turn.tsx:107`), alors que `domain/thread.ts`
         * le lit depuis D-0036 (`AC-1`). Collant une fois posé : `summary` ne revient jamais à faux
         * pour un message donné.
         */
        compaction: message.compaction === true || existing?.compaction === true,
      },
    },
  }
}

function updatePart(state: ChatState, messageID: string, partID: string, change: (part: ThreadPart) => ThreadPart | undefined): ChatState {
  const message = state.messages[messageID]
  if (!message) return state
  let found = false
  const parts = message.parts.flatMap((part) => {
    if (part.id !== partID) return [part]
    const next = change(part)
    found = true
    return next ? [next] : []
  })
  if (!found) return state
  return { ...state, messages: { ...state.messages, [messageID]: { ...message, parts } } }
}

/**
 * Applique un événement. Retourne **le même objet** quand rien ne change : un rendu qui reçoit un état
 * identique ne se recalcule pas, et un flux qui envoie des battements toutes les 10 s n'allume donc
 * aucun travail.
 */
export function applyEvent(state: ChatState, event: StreamEvent): ChatState {
  switch (event.type) {
    case "ignored":
      return state

    case "connection":
      return state.connected === event.connected ? state : { ...state, connected: event.connected }

    case "message": {
      if (event.sessionID !== state.sessionId) return state
      return putMessage(state, {
        id: event.id,
        role: event.role,
        created: event.created,
        /**
         * `completed` **doit** traverser cette réduction (D-0036). Il manquait ici alors que
         * `putMessage` le conservait (`:655`) : la fin du tour arrivait par le flux, était extraite
         * par `toStreamEvent`, puis jetée à la reconstruction du message. Conséquence mesurée : la
         * ligne d'état survivait 92 s après `time.completed` (`Working for 1m 42s`, F-QA-30).
         */
        completed: event.completed,
        compaction: event.compaction,
        error: event.error,
        parts: [],
      })
    }

    case "part": {
      if (event.sessionID !== state.sessionId) return state
      const message = state.messages[event.messageID]
      const base: StreamMessage = message ?? { id: event.messageID, role: "assistant", parts: [] }
      const parts = base.parts.some((part) => part.id === event.part.id)
        ? base.parts.map((part) => (part.id === event.part.id ? event.part : part))
        : [...base.parts, event.part]
      const next = touch(state, event.messageID)
      return { ...next, messages: { ...next.messages, [event.messageID]: { ...base, parts } } }
    }

    case "delta": {
      if (event.sessionID !== state.sessionId) return state
      /**
       * Le delta s'applique au **texte et au raisonnement** (correctif du 2026-11-08).
       *
       * Le serveur publie les deux : `processor.ts:472` appelle `updatePartDelta` sur la partie de
       * raisonnement exactement comme sur la partie de texte (`field: "text"`, `delta`). Cette
       * réduction ne traitait que `kind: "text"`, donc **chaque delta de raisonnement était jeté** :
       * la partie ne se remplissait qu'à son `part.updated` final, c'est-à-dire à la fin de l'épisode —
       * souvent au moment où un outil démarre. Symptôme constaté : le bloc de raisonnement n'apparaît
       * qu'à la première exécution d'outil, et déjà complet.
       */
      return updatePart(state, event.messageID, event.partID, (part) =>
        part.kind === "text" || part.kind === "reasoning" ? { ...part, text: part.text + event.delta } : part,
      )
    }

    case "part-removed": {
      if (event.sessionID !== state.sessionId) return state
      return updatePart(state, event.messageID, event.partID, () => undefined)
    }

    case "message-removed": {
      if (event.sessionID !== state.sessionId) return state
      if (!state.messages[event.messageID]) return state
      const messages = { ...state.messages }
      delete messages[event.messageID]
      return { ...state, messages, order: state.order.filter((id) => id !== event.messageID) }
    }

    case "status": {
      if (event.sessionID !== state.sessionId) return state
      if (state.status === event.status && state.retry === event.detail) return state
      return { ...state, status: event.status, retry: event.detail }
    }

    case "permission-added": {
      if (event.request.sessionID !== state.sessionId) return state
      if (state.permissions.some((entry) => entry.id === event.request.id)) return state
      return { ...state, permissions: [...state.permissions, event.request] }
    }

    case "permission-cleared": {
      if (event.sessionID !== state.sessionId) return state
      const permissions = state.permissions.filter((entry) => entry.id !== event.requestID)
      return permissions.length === state.permissions.length ? state : { ...state, permissions }
    }

    case "question-added": {
      if (event.request.sessionID !== state.sessionId) return state
      if (state.questions.some((entry) => entry.id === event.request.id)) return state
      return { ...state, questions: [...state.questions, event.request] }
    }

    case "question-cleared": {
      if (event.sessionID !== state.sessionId) return state
      const questions = state.questions.filter((entry) => entry.id !== event.requestID)
      return questions.length === state.questions.length ? state : { ...state, questions }
    }
  }
}

/**
 * Pose l'historique lu par `GET /session/{id}/message` **sous** ce qui est déjà arrivé par le flux.
 *
 * L'ordre compte : entre l'ouverture de la page et la réponse de l'historique, un tour a pu commencer.
 * Écraser l'état vivant par l'historique perdrait ce tour ; fusionner garde les deux, et les messages
 * déjà présents (même `id`) ne sont pas remplacés — le flux est plus récent que la requête.
 */
export function withHistory(state: ChatState, history: StreamMessage[]): ChatState {
  let next = state
  for (const message of history) {
    const known = next.messages[message.id]
    if (!known) {
      next = putMessage(next, message)
      continue
    }
    /**
     * Le message existe déjà (le flux l'a créé avant l'hydratation) : on **complète** les métadonnées
     * que seul l'historique porte — `agent` et `model`. Ne traiter que les messages inconnus perdait
     * ces deux champs, donc le compositeur retombait sur les valeurs par défaut du serveur au lieu du
     * modèle réellement employé (constaté le 2026-11-11 sur une session en `opencode-go`).
     */
    if (known.agent === message.agent && known.model === message.model) continue
    next = {
      ...next,
      messages: {
        ...next.messages,
        [message.id]: { ...known, agent: message.agent ?? known.agent, model: message.model ?? known.model },
      },
    }
  }

  const known = new Set(history.map((message) => message.id))
  const leading = history.map((message) => message.id)
  const trailing = next.order.filter((id) => !known.has(id))
  const order = [...leading, ...trailing].filter((id, index, all) => all.indexOf(id) === index)
  return { ...next, order, status: next.status }
}

/** Le fil dans l'ordre : ce que l'écran parcourt. */
export function orderedMessages(state: ChatState): StreamMessage[] {
  return state.order.flatMap((id) => {
    const message = state.messages[id]
    return message ? [message] : []
  })
}

/** Y a-t-il quelque chose à décider ? Sert à l'en-tête et au défilement automatique. */
export function needsAttention(state: ChatState): boolean {
  return state.permissions.length > 0 || state.questions.length > 0
}
