/**
 * Le client HTTP du transport — **le seul endroit** qui appelle `fetch`.
 *
 * Une requête, une erreur typée, et rien d'autre. Ce que ce fichier refuse volontairement :
 *  - avaler une erreur : une erreur de transport se voit dans le rail, pas dans la console ;
 *  - deviner le format : une réponse qui n'est pas du JSON est une erreur de transport, pas un
 *    tableau vide. Le 2026-11-03, Vite a servi `index.html` avec un **200** pour un préfixe absent
 *    de `API_PREFIXES` — un `res.json()` optimiste rendait alors un objet HTML, et l'écran affichait
 *    « aucun projet » au lieu de la panne ;
 *  - nommer une route : les chemins sont fournis par `rail.ts`, ce fichier ne connaît que des URL.
 *
 * Les requêtes passent par le proxy de Vite (`vite.config.ts` → `API_PREFIXES`), donc en chemin
 * relatif : jamais `http://127.0.0.1:4096` en dur, sinon la page ne fonctionne qu'en local.
 */

export class TransportError extends Error {
  constructor(
    message: string,
    readonly path: string,
    readonly status?: number,
  ) {
    super(message)
    this.name = "TransportError"
  }
}

/** Une requête JSON, annulable, qui échoue proprement. */
export async function getJSON<T>(path: string, signal?: AbortSignal): Promise<T> {
  return request<T>("GET", path, undefined, signal)
}

/**
 * Un envoi JSON — **une écriture sur le serveur**, donc jamais déclenchée sans geste de l'utilisateur.
 * Ce fichier ne décide pas quand l'appeler : il sait seulement comment le faire échouer proprement.
 */
export async function postJSON<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T> {
  return request<T>("POST", path, body, signal)
}

/** Une modification partielle — `PATCH /session/{id}` pour renommer, par exemple. */
export async function patchJSON<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T> {
  return request<T>("PATCH", path, body, signal)
}

/**
 * Une suppression.
 *
 * Elle existe parce que la première version envoyait un `POST` sur la route de suppression : le
 * serveur répondait, la session restait, et rien ne le signalait. Constaté en relisant l'OpenAPI
 * (`session.delete` = `DELETE /session/{sessionID}`) le 2026-11-03.
 */
export async function deleteJSON<T>(path: string, signal?: AbortSignal): Promise<T> {
  return request<T>("DELETE", path, undefined, signal)
}

async function request<T>(
  method: "GET" | "POST" | "PATCH" | "DELETE",
  path: string,
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  let response: Response
  try {
    response = await fetch(path, {
      method,
      signal,
      headers: body === undefined ? { accept: "application/json" } : { accept: "application/json", "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch (cause) {
    if (signal?.aborted) throw cause
    throw new TransportError(`Network error on ${method} ${path}`, path)
  }

  if (!response.ok) {
    throw new TransportError(`HTTP ${response.status} on ${method} ${path}`, path, response.status)
  }

  const type = response.headers.get("content-type") ?? ""
  if (!type.includes("application/json")) {
    // Le cas mesuré : un 200 avec `text/html` (préfixe absent du proxy).
    throw new TransportError(`Expected JSON on ${method} ${path}, received ${type || "no content-type"}`, path, response.status)
  }

  try {
    return (await response.json()) as T
  } catch {
    throw new TransportError(`Malformed JSON on ${method} ${path}`, path, response.status)
  }
}
