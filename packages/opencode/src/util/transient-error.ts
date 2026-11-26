import { isRecord } from "./record"

/**
 * Codes that runtimes (undici, Bun, node:net) attach to transport incidents. They carry no
 * HTTP status, so a provider SDK cannot classify them: a lookup walks the code instead.
 */
export const TRANSIENT_ERROR_CODES = [
  "econnreset",
  "econnrefused",
  "econnaborted",
  "econnnotcallable", // some runtimes report a closed socket this way
  "eaddrnotavail",
  "enotfound",
  "eai_again",
  "ehostunreach",
  "enetunreach",
  "ehostdown",
  "etimedout",
  "esockettimedout",
  "epipe",
  "err_socket_closed",
  "err_stream_closed",
  "und_err_socket",
  "und_err_connect_timeout",
  "und_err_headers_timeout",
  "und_err_body_timeout",
  "und_err_body",
  "und_err_response",
]

/**
 * Message fragments left by a transport incident — DNS lookup, unreachable host, connection
 * cut mid-stream, provider-side 5xx. They appear with no status and often with
 * `isRetryable: false` on the SDK wrapper, so the text is the only trace to read.
 */
export const TRANSIENT_MESSAGE_PATTERNS = [
  "fetch failed",
  "failed to fetch",
  "cannot connect to api",
  // Bun's connection-refused wording (« Unable to connect. Is the computer able to
  // access the url? ») : c'est la forme que prend une coupure de serveur local, et
  // elle n'était pas classée transitoire — la TUI quittait donc sur un blip de boot.
  "unable to connect",
  "network error",
  "network request failed",
  "socket hang up",
  "socket closed",
  "socket connection was closed",
  "socket connection closed",
  "connection was closed",
  "connection closed",
  "connection reset",
  "connection refused",
  "connection timeout",
  "connect timeout",
  "econnreset",
  "econnrefused",
  "econnaborted",
  "etimedout",
  "esockettimedout",
  "epipe",
  "eai_again",
  // Une resolution DNS qui echoue (`getaddrinfo ENOTFOUND opencode.ai`) n'a ni statut HTTP ni
  // marque de retry du SDK : elle n'arretait donc pas la session, elle la cassait definitivement.
  "enotfound",
  "getaddrinfo",
  "ehostunreach",
  "enetunreach",
  "premature close",
  "other side closed",
  "response ended prematurely",
  "unexpected eof",
  "unexpected end of",
  "incomplete chunked",
  "rst_stream",
  "stream reset",
  "http/2 stream",
  "terminated",
  "stream closed",
  "stream ended",
  "stream error",
  "timed out",
  "timeout",
  "temporarily unavailable",
  "service unavailable",
  "bad gateway",
  "gateway timeout",
  "internal server error",
  "server_error",
  "server error",
  "no healthy upstream",
  "upstream connect error",
  "upstream request timeout",
]

const MAX_CAUSE_DEPTH = 4

/**
 * Statuses that end a provider call while resolving on their own: timed out, too early, too
 * many requests. They join the 5xx even when the provider SDK does not mark them retryable.
 */
export const RETRYABLE_STATUS = new Set([408, 425, 429])

export function isTransientStatus(status: number | undefined) {
  if (status === undefined) return false
  return status >= 500 || RETRYABLE_STATUS.has(status)
}

export function isTransientCode(value: string | undefined) {
  if (!value) return false
  return TRANSIENT_ERROR_CODES.includes(value.toLowerCase())
}

export function isTransientMessage(text: string | undefined) {
  if (typeof text !== "string" || !text) return false
  const lower = text.toLowerCase()
  return TRANSIENT_MESSAGE_PATTERNS.some((pattern) => lower.includes(pattern))
}

function nestedJSON(text: string) {
  const trimmed = text.trim()
  if (!trimmed.startsWith("{")) return undefined
  try {
    return JSON.parse(trimmed) as unknown
  } catch {
    return undefined
  }
}

function readTransientBody(body: Record<string, unknown>) {
  const error = body.error
  if (!isRecord(error)) return false
  if (typeof error.code === "string" && isTransientCode(error.code)) return true
  return typeof error.message === "string" && isTransientMessage(error.message)
}

/**
 * Whether an error, or anything in its `cause` chain, reads as a transport incident rather
 * than a verdict from the provider. Accepts `Error`s, named errors (`{ name, data }`), plain
 * thrown records and bare strings, because providers surface all four shapes.
 */
/**
 * Rejoue une lecture dont l'échec est un incident de transport, avec un backoff court.
 *
 * Le cas mesuré : une TUI attachée à un serveur détaché qui redémarre (rechargement à
 * chaud, reprise de port) reçoit « Unable to connect » pendant quelques centaines de
 * millisecondes ; la requête échouait du premier coup et le bootstrap fatal quittait
 * l'application en abandonnant la session. Une lecture est sans effet de bord : la
 * rejouer est sûr. Un échec non transitoire (4xx, erreur métier) sort immédiatement.
 */
export async function retryTransient<T>(
  run: () => Promise<T>,
  options: { attempts?: number; baseDelayMs?: number } = {},
): Promise<T> {
  const attempts = Math.max(1, options.attempts ?? 3)
  const baseDelayMs = Math.max(0, options.baseDelayMs ?? 400)
  let last: unknown
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      return await run()
    } catch (error) {
      last = error
      if (attempt === attempts || !isTransientError(error)) throw error
      await new Promise((resolve) => setTimeout(resolve, baseDelayMs * 2 ** (attempt - 1)))
    }
  }
  throw last
}

export function isTransientError(error: unknown, depth = 0): boolean {
  if (error === undefined || error === null || depth > MAX_CAUSE_DEPTH) return false
  if (typeof error === "string") return isTransientMessage(error)
  if (typeof error !== "object") return false

  const record = error as Record<string, unknown>
  if (typeof record.code === "string" && isTransientCode(record.code)) return true
  if (typeof record.message === "string") {
    if (isTransientMessage(record.message)) return true
    const body = nestedJSON(record.message)
    if (isRecord(body) && readTransientBody(body)) return true
  }

  const data = record.data
  if (isRecord(data)) {
    if (typeof data.code === "string" && isTransientCode(data.code)) return true
    if (typeof data.message === "string" && isTransientMessage(data.message)) return true
    const metadata = data.metadata
    if (isRecord(metadata)) {
      if (typeof metadata.code === "string" && isTransientCode(metadata.code)) return true
      if (typeof metadata.message === "string" && isTransientMessage(metadata.message)) return true
    }
  }

  const metadata = record.metadata
  if (isRecord(metadata)) {
    if (typeof metadata.code === "string" && isTransientCode(metadata.code)) return true
    if (typeof metadata.message === "string" && isTransientMessage(metadata.message)) return true
  }

  if (isTransientError(record.cause, depth + 1)) return true
  return isTransientError(record.reason, depth + 1)
}

/** Best-effort transport code for diagnostics (`ECONNRESET`, `und_err_socket`, …). */
export function transientCode(error: unknown, depth = 0): string | undefined {
  if (error === undefined || error === null || depth > MAX_CAUSE_DEPTH) return undefined
  if (typeof error !== "object") return undefined
  const record = error as Record<string, unknown>
  if (typeof record.code === "string" && isTransientCode(record.code)) return record.code
  const data = record.data
  if (isRecord(data) && typeof data.code === "string" && isTransientCode(data.code)) return data.code
  return transientCode(record.cause, depth + 1) ?? transientCode(record.reason, depth + 1)
}

export * as TransientError from "./transient-error"
