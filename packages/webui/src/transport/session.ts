import { deleteJSON, getJSON, patchJSON, postJSON, TransportError } from "./client"
import { streamError, streamTokens, toPart, type StreamMessage } from "../domain/stream"
import { directoriesFromRaw } from "./rail"

/**
 * Les messages d'une session — lecture, envoi, suppression d'une session.
 *
 * Formes relevées sur le serveur le 2026-11-03, pas devinées :
 *  - `GET /session/{id}/message` rend `[{ info: { id, role, time }, parts: [...] }]` ;
 *  - `POST /session/{id}/message` (`session.prompt`) exige `parts` et **seulement** `parts` pour un
 *    message simple — tous les autres champs sont facultatifs ;
 *  - les parties utiles sont `text` ; `reasoning`, `step-start` et `tool` existent aussi, et c'est
 *    `domain/thread.ts` qui décide de ce qui s'affiche.
 *
 * Le sous-ensemble est **choisi** ici : une session réelle a rendu 14 parties pour un message, dont
 * un raisonnement de 1 800 mots. Un écran ne reçoit jamais l'objet brut du transport (ADR-014).
 */

export type ApiPart = {
  type: string
  text?: string
}

export type ApiMessage = {
  info?: {
    id?: string
    role?: string
    time?: { created?: number; completed?: number }
  }
  parts: ApiPart[]
}

export type ApiSessionInfo = {
  id: string
  title?: string
  directory?: string
  projectID?: string
  time?: { created?: number; updated?: number }
}

function asArray(raw: unknown, path: string): unknown[] {
  if (!Array.isArray(raw)) throw new TransportError(`Expected an array on ${path}`, path)
  return raw
}

function narrowPart(raw: unknown): ApiPart | undefined {
  if (typeof raw !== "object" || raw === null) return undefined
  const value = raw as Record<string, unknown>
  if (typeof value.type !== "string") return undefined
  return { type: value.type, text: typeof value.text === "string" ? value.text : undefined }
}

function narrowMessage(raw: unknown): ApiMessage | undefined {
  if (typeof raw !== "object" || raw === null) return undefined
  const value = raw as Record<string, unknown>
  const info = typeof value.info === "object" && value.info !== null ? (value.info as Record<string, unknown>) : {}
  const time = typeof info.time === "object" && info.time !== null ? (info.time as Record<string, unknown>) : {}
  const parts = Array.isArray(value.parts)
    ? value.parts.map(narrowPart).filter((part): part is ApiPart => part !== undefined)
    : []

  return {
    info: {
      id: typeof info.id === "string" ? info.id : undefined,
      role: typeof info.role === "string" ? info.role : undefined,
      time: {
        created: typeof time.created === "number" ? time.created : undefined,
        completed: typeof time.completed === "number" ? time.completed : undefined,
      },
    },
    parts,
  }
}

function narrowSessionInfo(raw: unknown): ApiSessionInfo {
  const value = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>
  const time = typeof value.time === "object" && value.time !== null ? (value.time as Record<string, unknown>) : {}
  return {
    id: typeof value.id === "string" ? value.id : "",
    title: typeof value.title === "string" ? value.title : undefined,
    directory: typeof value.directory === "string" ? value.directory : undefined,
    projectID: typeof value.projectID === "string" ? value.projectID : undefined,
    time: {
      created: typeof time.created === "number" ? time.created : undefined,
      updated: typeof time.updated === "number" ? time.updated : undefined,
    },
  }
}

/** Les messages d'une session, du plus ancien au plus récent. */
export async function listMessages(sessionId: string, signal?: AbortSignal): Promise<ApiMessage[]> {
  const path = `/session/${encodeURIComponent(sessionId)}/message`
  const raw = await getJSON<unknown>(path, signal)
  return asArray(raw, path)
    .map(narrowMessage)
    .filter((message): message is ApiMessage => message !== undefined)
}

/**
 * L'historique, projeté **par le même réducteur que le flux** (`domain/stream.ts#toPart`).
 *
 * Sans ça, un tour rechargé et un tour arrivé en direct auraient deux formes différentes : celui de
 * l'historique perdrait ses états d'outil, ou les afficherait avec d'autres règles. Une seule fonction
 * de forme, deux sources — c'est la seule façon d'éviter que les deux divergent au premier changement.
 */
/**
 * Le couple fournisseur/modèle qu'un message a réellement employé, tel que le serveur le pose dans
 * `info.model`. Une forme incomplète est ignorée plutôt que devinée : afficher un modèle faux vaut
 * moins que ne rien affirmer.
 */
function promptModel(value: unknown): { providerID: string; modelID: string; variant?: string } | undefined {
  if (typeof value !== "object" || value === null) return undefined
  const model = value as Record<string, unknown>
  if (typeof model.providerID !== "string" || typeof model.modelID !== "string") return undefined
  return {
    providerID: model.providerID,
    modelID: model.modelID,
    variant: typeof model.variant === "string" ? model.variant : undefined,
  }
}

export async function listStreamMessages(sessionId: string, signal?: AbortSignal): Promise<StreamMessage[]> {
  const path = `/session/${encodeURIComponent(sessionId)}/message`
  const raw = await getJSON<unknown>(path, signal)
  const list = Array.isArray(raw) ? raw : []

  return list.flatMap((entry) => {
    if (typeof entry !== "object" || entry === null) return []
    const message = entry as {
      info?: {
        id?: unknown
        role?: unknown
        time?: { created?: unknown; completed?: unknown }
        error?: unknown
        agent?: unknown
        model?: unknown
        tokens?: unknown
      }
      parts?: unknown
    }
    const id = typeof message.info?.id === "string" ? message.info.id : ""
    if (!id) return []
    const parts = Array.isArray(message.parts) ? message.parts : []
    return [
      {
        id,
        role: message.info?.role === "user" ? ("user" as const) : ("assistant" as const),
        created: typeof message.info?.time?.created === "number" ? message.info.time.created : undefined,
        // Relevé du 2026-11-11 : un message assistant en échec arrive avec `parts: []` et
        // `info.error`. Sans cette projection, l'historique relu ne portait aucune trace de l'échec.
        error: streamError(message.info?.error),
        /**
         * L'agent et le modèle **réellement employés** pour ce message : le serveur les pose dans
         * `info` à l'envoi. Sans eux, le compositeur ne pouvait afficher que les valeurs par défaut du
         * serveur — constaté le 2026-11-11 sur une session menée en `opencode-go/deepseek-v4.1-flash`
         * variante `high`, dont la pastille annonçait « Command Code GOAT · DeepSeek V4.1 Flash ».
         */
        agent: typeof message.info?.agent === "string" ? message.info.agent : undefined,
        model: promptModel(message.info?.model),
        // La fin du tour et les jetons produits : sans eux, un tour relu n'aurait ni durée ni débit, et
        // l'information ne vivrait que pendant le stream — donc jamais pour l'historique.
        completed: typeof message.info?.time?.completed === "number" ? message.info.time.completed : undefined,
        tokens: streamTokens(message.info?.tokens),
        parts: parts.flatMap((part) => {
          const projected = toPart(part, sessionId, id)
          return projected ? [projected] : []
        }),
      },
    ]
  })
}

/** Le corps d'un message : du texte, et/ou des fichiers (`FilePart`, `message-v2.ts:5904`). */
export type PromptPart =
  | { type: "text"; text: string }
  | { type: "file"; mime: string; filename: string; url: string }

/** Envoie un message. **Écriture** : ne part que d'un geste de l'utilisateur. */
export async function sendPrompt(
  sessionId: string,
  parts: PromptPart[],
  options: { agent?: string; model?: { providerID: string; modelID: string }; variant?: string } = {},
  signal?: AbortSignal,
): Promise<void> {
  const path = `/session/${encodeURIComponent(sessionId)}/message`
  /**
   * Le corps accepte `agent` — relevé dans l'OpenAPI du serveur le 2026-11-03
   * (`requestBody.schema.properties.agent: {type: "string"}`), pas supposé. Le champ n'est envoyé que
   * s'il est choisi : une chaîne vide ferait retomber le serveur sur son défaut sans qu'on sache
   * lequel, alors qu'une absence est explicite.
   */
  const body: Record<string, unknown> = { parts }
  if (options.agent) body.agent = options.agent
  // `model` est dans `PromptInput` (`{ providerID, modelID }`, relevé dans
  // `packages/opencode/src/session/prompt.ts:3274`) : le sélecteur de l'accueil peut donc choisir le
  // modèle sans passer par les réglages du serveur.
  if (options.model) body.model = options.model
  /**
   * `variant` est dans `PromptInput` (`prompt.ts:3283`) : l'effort de raisonnement se choisit **par
   * message**, pas par session. Absent quand l'utilisateur n'a rien choisi, pour que le serveur applique
   * la variante de l'agent ou celle du modèle sans qu'on prétende avoir décidé.
   */
  if (options.variant) body.variant = options.variant
  await postJSON<unknown>(path, body, signal)
}

/**
 * Interrompt le tour en cours — `POST /session/{id}/abort`.
 *
 * Nécessaire dès qu'une réponse arrive en flux : sans lui, un agent parti sur une mauvaise piste ne
 * s'arrête qu'en fermant l'onglet, et le tour continue sur le serveur.
 */
export async function abortSession(sessionId: string, signal?: AbortSignal): Promise<void> {
  await postJSON<unknown>(`/session/${encodeURIComponent(sessionId)}/abort`, {}, signal)
}

/** Une sous-session telle que l'arbre la consomme. `parentID` vient de la route, jamais deviné. */
export type ChildSession = {
  id: string
  parentID: string
  agent?: string
  title?: string
  created?: number
}

/**
 * Les **descendants** d'une session — `GET /session/:id/children`, récursivement.
 *
 * `D-0027` prévoit ce repli : `GET /session?roots=false` dépend du dossier et d'une limite, donc une
 * session neuve pouvait n'avoir aucun enfant visible. La route `children` est une requête **par
 * `parent_id`** (`session.ts:614`), indépendante du dossier : elle rend les enfants directs, puis on
 * descend. Un identifiant déjà vu est écarté (cycle), et l'ordre reste parent avant enfant.
 *
 * Une requête par niveau, en parallèle entre frères : l'arbre réel est petit, et `Q3=b` demande tous
 * les descendants. Le client bâtit toujours l'arbre (`domain/agents.ts`), pas la route.
 */
export async function listChildSessions(parentId: string, signal?: AbortSignal): Promise<ChildSession[]> {
  const out: ChildSession[] = []
  const seen = new Set<string>([parentId])
  let frontier = [parentId]

  while (frontier.length > 0) {
    const pages = await Promise.all(
      frontier.map((id) => getJSON<unknown>(`/session/${encodeURIComponent(id)}/children`, signal)),
    )
    const next: string[] = []
    pages.forEach((page, index) => {
      const parent = frontier[index]
      for (const row of asArray(page, `/session/${encodeURIComponent(parent)}/children`)) {
        const child = narrowChildSession(row, parent)
        if (!child || seen.has(child.id)) continue
        seen.add(child.id)
        out.push(child)
        next.push(child.id)
      }
    })
    frontier = next
  }

  return out
}

/** Une ligne `Session.Info` réduite à ce que l'arbre utilise ; `parentID` vient de la route au besoin. */
function narrowChildSession(raw: unknown, fallbackParent: string): ChildSession | undefined {
  if (typeof raw !== "object" || raw === null) return undefined
  const value = raw as Record<string, unknown>
  const id = typeof value.id === "string" ? value.id : undefined
  if (!id) return undefined
  const time = typeof value.time === "object" && value.time !== null ? (value.time as Record<string, unknown>) : {}
  return {
    id,
    parentID: typeof value.parentID === "string" ? value.parentID : fallbackParent,
    agent: typeof value.agent === "string" ? value.agent : undefined,
    title: typeof value.title === "string" ? value.title : undefined,
    created: typeof time.created === "number" ? time.created : undefined,
  }
}

/** Une session seule — utile quand la route nomme un identifiant absent de la liste. */
export async function getSession(sessionId: string, signal?: AbortSignal): Promise<ApiSessionInfo> {
  const path = `/session/${encodeURIComponent(sessionId)}`
  return narrowSessionInfo(await getJSON<unknown>(path, signal))
}

/**
 * Supprime une session. **Écriture destructive** — appelée seulement derrière une confirmation en deux
 * temps dans le rail (`parts/ProjectBlock.tsx`), jamais depuis un simple survol — et **idempotente** :
 * un `404` est un succès.
 *
 * Défaut relevé le 2026-11-11 sur la page réelle : « dès que je supprime une session j'ai cette erreur
 * — Could not delete — HTTP 404 on DELETE /session/… », alors que la session était bien supprimée. La
 * ligne cliquée était **fantôme** : la session avait déjà été supprimée ailleurs (autre onglet, ou
 * `DELETE` direct), le rail gardait sa ligne, et le `404` du serveur disait exactement ce que
 * l'utilisateur voulait — la session n'existe plus. L'interface le présentait comme un échec et
 * l'obligeait à cliquer « Retry » pour voir disparaître une ligne déjà morte.
 *
 * Un `404` décrit donc ici l'état visé, pas une panne. Tout autre statut (401, 500, réseau) reste une
 * erreur : là, la session existe peut-être encore, et la dire est utile.
 */
export async function deleteSession(sessionId: string, signal?: AbortSignal): Promise<void> {
  try {
    await deleteJSON<unknown>(`/session/${encodeURIComponent(sessionId)}`, signal)
  } catch (cause) {
    if (cause instanceof TransportError && cause.status === 404) return
    throw cause
  }
}

/**
 * Renomme une session. `PATCH /session/{id}` accepte `title` (relevé sur l'OpenAPI le 2026-11-03 :
 * `title, permission, time, goalState`).
 *
 * Un titre vide est refusé **ici** plutôt qu'envoyé : le serveur l'accepterait, et la ligne
 * deviendrait muette dans le rail — un défaut qu'on ne peut plus cliquer puisqu'il n'a plus de nom.
 */
export async function renameSession(sessionId: string, title: string, signal?: AbortSignal): Promise<void> {
  const clean = title.trim()
  if (!clean) throw new TransportError("A session needs a name", `/session/${sessionId}`)
  await patchJSON<unknown>(`/session/${encodeURIComponent(sessionId)}`, { title: clean }, signal)
}

/**
 * Les sessions en cours de travail — `GET /session/status`.
 *
 * Mesuré le 2026-11-03 : la route rend `{}` sur une instance au repos. La **forme** d'une entrée
 * occupée n'a donc pas été observée ; c'est pourquoi seule la **présence de la clé** est exploitée :
 * une session dont l'identifiant apparaît est en cours, quel que soit le contenu. Inventer ici la
 * forme d'un objet qu'on n'a pas vu produirait une interface qui se trompe en silence.
 */
export async function fetchBusySessionIds(signal?: AbortSignal): Promise<Set<string>> {
  /**
   * `GET /session/status` **exige le dossier** : sans `?directory=`, il répond `{}` — donc « aucune
   * session ne travaille », ce qui laissait le rail muet (mesuré le 2026-11-11 :
   * `{}` sans paramètre, `{"ses_e388…":{"type":"busy"}}` avec). C'est la même dérivation que la liste
   * des sessions, et la même mécanique que le TUI (`sdk.client.session.status({ workspace })`).
   *
   * Seuls les `type: "busy"` comptent : le serveur peut décrire d'autres états, et une entrée présente
   * ne veut pas dire « en cours ».
   */
  const projectsRaw = await getJSON<unknown>("/project", signal).catch(() => [] as unknown[])
  const directories = directoriesFromRaw(projectsRaw)

  const queries = [
    "/session/status",
    ...directories.map((directory) => `/session/status?directory=${encodeURIComponent(directory)}`),
  ]
  const pages = await Promise.all(
    queries.map((query) => getJSON<unknown>(query, signal).catch(() => ({}) as unknown)),
  )

  const busy = new Set<string>()
  for (const page of pages) {
    if (typeof page !== "object" || page === null) continue
    for (const [sessionId, status] of Object.entries(page as Record<string, unknown>)) {
      if (!sessionId) continue
      if (typeof status === "object" && status !== null && (status as { type?: unknown }).type === "busy") {
        busy.add(sessionId)
      }
    }
  }
  return busy
}

/**
 * Créer une session vide.
 *
 * `POST /session` accepte `{title?, parentID?}` et rend la session créée (`{id, ...}`), relevé par sonde
 * le 2026-11-04 : un corps `{"title":"probe"}` a rendu un identifiant, et la session a ensuite accepté un
 * message puis un `DELETE`. Le prompt part **après**, dans un second appel : c'est ce qui permet de
 * choisir l'agent et le modèle au moment de l'envoi, et non à la création.
 */
/**
 * Créer une session — **dans un dossier donné** quand on le sait.
 *
 * `POST /session` déclare `directory` et `workspace` en **query** (relevé sur `GET /doc` le
 * 2026-11-09), et aucun champ de corps. Sans ce paramètre, la session naît dans le worktree du serveur,
 * quel que soit le dossier choisi dans l'interface.
 */
export async function createSession(
  input: { directory?: string } = {},
  signal?: AbortSignal,
): Promise<{ id: string }> {
  const query = input.directory ? `?directory=${encodeURIComponent(input.directory)}` : ""
  const created = await postJSON<{ id?: unknown }>(`/session${query}`, {}, signal)
  if (!created || typeof created.id !== "string" || created.id.length === 0) {
    throw new TransportError("POST /session did not return an id", "/session")
  }
  return { id: created.id }
}
