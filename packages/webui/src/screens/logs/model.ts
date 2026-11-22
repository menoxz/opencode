/**
 * La projection de la vue `Logs` (ADR-017 §H L2) — **pure**, sans Solid ni DOM.
 *
 * Ce qui se décide ici, et nulle part ailleurs : ce qu'une ligne **dit** (un libellé par type, un
 * résumé d'une ligne), l'ordre de lecture (du plus ancien au plus récent), et la borne du payload déplié.
 * Le composant ne calcule rien : il reçoit des lignes prêtes.
 *
 * **Pourquoi une forme d'entrée structurelle et pas `LoggedEvent` de `transport/`.** Un écran ne
 * connaît pas le transport (`packages/webui/AGENTS.md`, tableau des couches). `LogInput` décrit les
 * quatre champs que cette projection lit ; le journal du transport les porte déjà, donc la coque passe
 * ses entrées sans conversion, et `screens/logs` n'importe aucune couche basse.
 */

/** Les quatre champs lus sur une entrée du journal — la forme que le transport fournit déjà. */
export type LogInput = {
  seq: number
  at: number
  type?: string
  event?: unknown
}

export type LogRow = {
  /** Identifiant stable de la ligne : le `seq` monotone du journal. */
  seq: number
  /** Horodatage de réception, ms epoch. */
  at: number
  /** Le type **technique** normalisé — attribut `data-event`, jamais une phrase à l'écran. */
  type: string
  /** Le libellé lisible du type. C'est lui que la ligne affiche. */
  label: string
  /** Une ligne de contexte, sans JSON et sans vocabulaire interne. */
  summary: string
  /** Le payload brut, sérialisé et déjà borné : ce que le dépliage montre. */
  payload: string
}

/** Le payload déplié est borné : au-delà, ce n'est plus une inspection, c'est un dump. */
export const LOG_PAYLOAD_LINES = 20
/** Une seule ligne géante (un texte de réponse entier) ne doit pas non plus remplir la page. */
export const LOG_PAYLOAD_CHARS = 4096

export function logsCopy(): { empty: string; title: string } {
  return { empty: "No events yet", title: "Events" }
}

/**
 * Le libellé d'un type d'événement.
 *
 * Les types du protocole ne sont pas des phrases : `part`, `part-removed`, `delta` ne veulent rien dire
 * pour qui supervise une session. Le libellé dit **ce qui est arrivé** ; le type technique reste
 * disponible (attribut, payload) pour qui en a besoin.
 */
export function eventLabel(type: string): string {
  switch (type) {
    case "connection":
      return "Connection"
    case "message":
      return "Message"
    case "part":
      return "Content"
    case "delta":
      return "Streaming text"
    case "part-removed":
      return "Content removed"
    case "message-removed":
      return "Message removed"
    case "status":
      return "Session state"
    case "permission-added":
      return "Permission asked"
    case "permission-cleared":
      return "Permission answered"
    case "question-added":
      return "Question asked"
    case "question-cleared":
      return "Question answered"
    default:
      return "Event"
  }
}

function record(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : undefined
}

function text(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0 ? value : undefined
}

/** Une ligne, jamais deux : le résumé est ce qui tient sur la rangée fermée. */
function oneLine(value: string, max = 120): string {
  const flat = value.replace(/\s+/g, " ").trim()
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat
}

/** Le premier morceau lisible d'un texte — le début d'un delta suffit à reconnaître ce qui arrive. */
function snippet(value: string | undefined, max = 80): string | undefined {
  if (!value) return undefined
  const flat = value.replace(/\s+/g, " ").trim()
  return flat.length === 0 ? undefined : oneLine(flat, max)
}

/**
 * L'état d'une session, en mots d'écran. `busy` est un mot du harnais : il ne s'affiche pas
 * (`packages/webui/AGENTS.md`, « aucun mot interne du harnais »).
 */
function statusLabel(status: string): string {
  if (status === "idle") return "Idle"
  if (status === "retry") return "Retrying"
  return "Working"
}

/**
 * Le résumé d'une entrée — **sans JSON**. Une ligne qui afficherait `{"sessionID":"ses_…"}` ne se lit
 * pas : elle prend la place du fait qu'elle prétend rapporter.
 */
export function eventSummary(type: string, event: unknown): string {
  const value = record(event)
  if (!value) return ""

  switch (type) {
    case "connection":
      return value.connected === true ? "Connected" : "Disconnected"

    case "message": {
      const who = value.role === "user" ? "You" : "Agent"
      const tokens = record(value.tokens)
      const produced = typeof tokens?.output === "number" ? tokens.output : undefined
      const parts = [who, text(value.id)]
      if (produced !== undefined) parts.push(`${produced} words written`)
      if (record(value.error)) parts.push("failed")
      return oneLine(parts.filter(Boolean).join(" · "))
    }

    case "part": {
      const part = record(value.part)
      if (!part) return ""
      const kind = text(part.kind)
      if (kind === "step") {
        return oneLine([text(part.tool), text(part.title)].filter(Boolean).join(" · "))
      }
      if (kind === "reasoning") {
        const chars = typeof part.text === "string" ? part.text.length : 0
        return `Draft · ${chars} characters`
      }
      const body = snippet(text(part.text))
      return body ? `Text · ${body}` : "Empty text"
    }

    case "delta": {
      const body = snippet(text(value.delta))
      if (body) return oneLine(body)
      const size = typeof value.delta === "string" ? value.delta.length : 0
      return `${size} characters`
    }

    case "part-removed":
      return oneLine([text(value.messageID), text(value.partID)].filter(Boolean).join(" · "))

    case "message-removed":
      return text(value.messageID) ?? ""

    case "status": {
      const label = statusLabel(text(value.status) ?? "busy")
      const detail = snippet(text(value.detail))
      return detail ? `${label} · ${detail}` : label
    }

    case "permission-added": {
      const request = record(value.request)
      if (!request) return ""
      const patterns = Array.isArray(request.patterns)
        ? request.patterns.filter((entry): entry is string => typeof entry === "string")
        : []
      return oneLine([text(request.permission), patterns.join(" ")].filter(Boolean).join(" · "))
    }

    case "permission-cleared":
      return text(value.requestID) ?? ""

    case "question-added": {
      const request = record(value.request)
      const first = Array.isArray(request?.questions) ? record(request.questions[0]) : undefined
      return snippet(text(first?.question)) ?? ""
    }

    case "question-cleared":
      return text(value.requestID) ?? ""

    default:
      return ""
  }
}

/** Sérialise le payload et le borne : 20 lignes, 4 096 caractères, un marqueur quand on coupe. */
export function eventPayload(event: unknown): string {
  if (event === undefined) return ""
  let json: string
  try {
    json = JSON.stringify(event, null, 2)
  } catch {
    return ""
  }
  if (typeof json !== "string") return ""

  const clipped = json.length > LOG_PAYLOAD_CHARS ? `${json.slice(0, LOG_PAYLOAD_CHARS)}\n…` : json
  const lines = clipped.split("\n")
  if (lines.length <= LOG_PAYLOAD_LINES) return clipped
  return [...lines.slice(0, LOG_PAYLOAD_LINES), "…"].join("\n")
}

/**
 * Le journal → les lignes affichables, **du plus ancien au plus récent** (le plus récent en bas).
 *
 * Une entrée sans `type` est **ignorée** : elle produirait « undefined » dans l'attribut et un libellé
 * qui ne correspond à rien. Le tri se fait ici, sur `seq`, et non à l'entrée du journal : la projection
 * reste correcte quel que soit l'ordre qu'on lui donne.
 */
export function logRows(entries: readonly LogInput[]): LogRow[] {
  const rows: LogRow[] = []
  for (const entry of entries) {
    if (typeof entry.seq !== "number" || !Number.isFinite(entry.seq)) continue
    if (typeof entry.type !== "string" || entry.type.trim().length === 0) continue
    const at = typeof entry.at === "number" && Number.isFinite(entry.at) ? entry.at : 0
    rows.push({
      seq: entry.seq,
      at,
      type: entry.type,
      label: eventLabel(entry.type),
      summary: eventSummary(entry.type, entry.event),
      payload: eventPayload(entry.event),
    })
  }
  return rows.sort((left, right) => left.seq - right.seq)
}

/** L'heure de réception, en `HH:MM:SS` local — l'unité qui distingue deux rafales voisines. */
export function logTime(at: number): string {
  if (!Number.isFinite(at) || at <= 0) return ""
  const date = new Date(at)
  const pad = (value: number) => String(value).padStart(2, "0")
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}
