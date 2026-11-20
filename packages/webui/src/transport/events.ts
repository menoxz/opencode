import { toStreamEvent, type StreamEvent } from "../domain/stream"

/**
 * L'abonnement au flux du serveur — `GET /event` (ADR-016 décision 1).
 *
 * Trois choix, chacun vérifiable :
 *
 * 1. **`EventSource`, natif.** Il reconnecte seul (3 s), ne garde pas de socket zombie, et ne demande
 *    aucun code de reprise. Écrire un client `fetch` + `ReadableStream` aurait ajouté la reprise à la
 *    main, pour zéro capacité de plus.
 * 2. **Le transport ne normalise pas les événements** : il rend le JSON brut à `toStreamEvent`
 *    (`domain/stream.ts`). Une couche qui filtrerait ici devrait connaître chaque forme du serveur,
 *    et le contrat se vérifierait à deux endroits.
 * 3. **La source est injectable** (`createSource`). Sans ça, le seul moyen de tester la reconnexion
 *    serait un vrai serveur : c'est exactement le genre de test qu'on finit par ne pas écrire.
 *
 * Mesuré le 2026-11-03 : `GET /event` répond 200 en `text/event-stream`, envoie
 * `{"type":"server.connected"}` puis un `server.heartbeat` toutes les 10 s
 * (`server/routes/instance/httpapi/handlers/event.ts:30-44`).
 */

export type StreamMessageEvent = { data: string }

/** Le sous-ensemble d'`EventSource` utilisé — pour que le faux des tests n'ait pas à tout imiter. */
export type EventSourceLike = {
  addEventListener(type: "open", listener: () => void): void
  addEventListener(type: "message", listener: (event: StreamMessageEvent) => void): void
  addEventListener(type: "error", listener: () => void): void
  close(): void
}

export type BindStreamOptions = {
  /** Les événements **d'une même trame**, dans l'ordre d'arrivée. */
  onEvents: (events: readonly StreamEvent[]) => void
  /** `false` quand la connexion est tombée : l'écran le dit, l'abonnement se rétablit seul. */
  onConnection: (connected: boolean) => void
  url?: string
  createSource?: (url: string) => EventSourceLike
  /** Planificateur de la vidange. Injectable : un test ne doit pas attendre une vraie frame. */
  schedule?: (flush: () => void) => void
}

/**
 * Une frame — ou un tour de boucle si `requestAnimationFrame` n'existe pas (jsdom, onglet caché).
 *
 * Le regroupement par trame est le correctif de fluidité du 2026-11-08. Mesuré avant : chaque message
 * SSE déclenchait sa propre écriture d'état, donc sa propre projection du fil (`threadTurns` sur tous
 * les messages) et son propre rendu. Un token par écriture, à ~50 tokens par seconde, c'est 50
 * projections par seconde pour un contenu qui n'est lu qu'une fois par frame de 16 ms.
 */
function nextFrame(flush: () => void): void {
  if (typeof requestAnimationFrame === "function") {
    requestAnimationFrame(() => flush())
    return
  }
  setTimeout(flush, 16)
}

/**
 * Un cadre SSE → un événement normalisé, ou rien.
 *
 * Un `data:` illisible est **ignoré** sans jeter : un flux qui casse le réducteur à cause d'un
 * battement de forme inattendue arrête toute la session, et l'utilisateur voit un fil figé sans
 * savoir pourquoi.
 */
export function parseFrame(data: string): StreamEvent | undefined {
  const trimmed = data.trim()
  if (trimmed.length === 0) return undefined
  try {
    return toStreamEvent(JSON.parse(trimmed))
  } catch {
    return undefined
  }
}

/* ------------------------------------------------------------------ */
/* Le journal borné des événements reçus (ADR-017 §H L2)              */
/* ------------------------------------------------------------------ */

/**
 * La capacité du journal — **fixe**, et c'est le point.
 *
 * Une session de plusieurs centaines d'appels produit des dizaines de milliers de `delta` : un tableau
 * qui les garde tous est une fuite qui se lit comme une fonctionnalité, jusqu'à l'onglet qui meurt.
 * 200 entrées suffisent à voir ce qui arrive *maintenant*, et le plus ancien sort en premier.
 */
export const EVENT_LOG_CAPACITY = 200

/**
 * Une entrée du journal : un événement **normalisé** reçu, daté et numéroté.
 *
 * `seq` est monotone et jamais réutilisé — c'est l'identifiant stable d'une ligne à l'écran, celui sur
 * lequel un test peut s'appuyer. `event` est gardé **entier** : la vue le déplie pour inspection, et
 * projeter ici ce qu'on ne sait pas encore afficher obligerait à revenir dans le transport au premier
 * changement de la vue.
 */
export type LoggedEvent = {
  seq: number
  /** Horodatage de réception, ms epoch. Un lot arrivé dans la même frame partage son instant. */
  at: number
  /** Le type normalisé (`message`, `part`, `delta`…) — technique, jamais une phrase à l'écran. */
  type: string
  event: StreamEvent
}

/** Le tampon, **le plus ancien en tête** : la lecture inverse, l'écriture pousse. */
const log: LoggedEvent[] = []
let logSeq = 0
const logListeners = new Set<(rows: readonly LoggedEvent[]) => void>()

/**
 * Enregistre des événements reçus, puis prévient les abonnés.
 *
 * `ignored` n'entre pas : c'est le sort des battements de cœur (`server.heartbeat`) et des formes
 * inconnues. Les conserver remplirait les 200 places de bruit en une demi-heure et évacuerait ce qu'on
 * venait lire.
 */
export function recordEvents(events: readonly StreamEvent[], at: number = Date.now()): boolean {
  let added = false
  for (const event of events) {
    if (event.type === "ignored") continue
    logSeq += 1
    log.push({ seq: logSeq, at, type: event.type, event })
    added = true
  }
  if (!added) return false
  // `splice` et non un deuxième tableau : la borne porte sur le tampon lui-même, aucun doublon de
  // référence ne vit à côté de ce que la vue lit.
  if (log.length > EVENT_LOG_CAPACITY) log.splice(0, log.length - EVENT_LOG_CAPACITY)
  const rows = readEventLog()
  for (const listener of logListeners) listener(rows)
  return true
}

/** Le journal **du plus récent au plus ancien** : l'ordre dans lequel on le lit à l'écran. */
export function readEventLog(): readonly LoggedEvent[] {
  return log.slice().reverse()
}

/** Abonne un lecteur (la coque). Rend le désabonnement ; le premier appel livre l'état courant. */
export function subscribeEventLog(listener: (rows: readonly LoggedEvent[]) => void): () => void {
  logListeners.add(listener)
  listener(readEventLog())
  return () => {
    logListeners.delete(listener)
  }
}

/** Vide le journal. Réservé aux tests et à la fermeture complète : une session n'efface pas l'autre. */
export function resetEventLog(): void {
  log.length = 0
  logSeq = 0
  const rows = readEventLog()
  for (const listener of logListeners) listener(rows)
}

/** Ouvre le flux et rend la fonction qui le ferme. */
export function bindStream(options: BindStreamOptions): () => void {
  /**
   * `/global/event` et **pas** `/event`.
   *
   * Mesuré le 2026-11-08 sur le serveur de développement : `/event` est borné à un dossier et ne livre
   * que `server.connected` et `server.heartbeat` — aucun événement de session, même quand une session
   * tourne dans ce dossier. Résultat côté écran : envoi sans effet visible, agent qui travaille quand
   * même, et fil qui ne se remplit qu'au rechargement par REST.
   */
  const url = options.url ?? "/global/event"
  const create = options.createSource ?? ((target: string) => new EventSource(target) as unknown as EventSourceLike)

  let closed = false
  let source: EventSourceLike
  const schedule = options.schedule ?? nextFrame
  /**
   * Les événements lus depuis le dernier rendu, et l'état de la vidange.
   *
   * On **accumule** puis on rend la main une fois : `applyEvent` reste pur et par événement, c'est
   * l'écriture d'état qui est groupée (voir `shell/live.ts`). Un `if (scheduled)` évite d'empiler
   * plusieurs frames quand le flux débite plus vite qu'il ne s'affiche.
   */
  const pending: StreamEvent[] = []
  let scheduled = false
  const flush = () => {
    scheduled = false
    if (closed) return
    if (pending.length === 0) return
    const batch = pending.splice(0, pending.length)
    options.onEvents(batch)
  }

  try {
    source = create(url)
  } catch {
    options.onConnection(false)
    return () => undefined
  }

  source.addEventListener("open", () => {
    if (!closed) options.onConnection(true)
  })

  source.addEventListener("message", (event) => {
    if (closed) return
    const parsed = parseFrame(event.data)
    if (!parsed) return
    /**
     * Le journal enregistre à la **réception**, pas à la vidange : c'est ce qui est arrivé du serveur
     * qu'on inspecte. Un lot encore en attente quand la page se ferme a bien été reçu.
     */
    recordEvents([parsed])
    pending.push(parsed)
    if (scheduled) return
    scheduled = true
    schedule(flush)
  })

  /**
   * `error` ne veut pas dire « fini » : `EventSource` retente seul. On le dit à l'écran (le fil
   * affiche « reconnecting ») et on **garde** la source ouverte — la fermer ici couperait la reprise
   * automatique, et il faudrait la réécrire.
   */
  source.addEventListener("error", () => {
    if (!closed) options.onConnection(false)
  })

  return () => {
    closed = true
    source.close()
  }
}
