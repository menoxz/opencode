/**
 * Répartition des changements de fichiers vers les abonnés du rechargement à chaud.
 *
 * Un seul propriétaire observe les fichiers (`owner.ts`) ; ce module décide **à qui** un chemin
 * appartient, **quand** le lot est prêt (debounce) et **à quelle fréquence** on accepte de répéter le
 * même chemin (cooldown). Il est pur : pas de `fs`, pas de minuterie réelle — le temps est injecté —
 * donc testable sans disque ni attente.
 *
 * Pourquoi un cooldown : mesuré le 2026-10-23, des watchers re-armés à chaque rechargement produisaient
 * 313 reloads en 8 minutes (serveur à 100 % CPU). Un rechargement qui provoque l'événement qui le
 * déclenche doit être étouffé au niveau du répartiteur, pas dans chaque registre.
 */

export type Kind = "skill" | "agent" | "plugin" | "config" | "instruction"

const PATTERNS: ReadonlyArray<{ kind: Kind; test: (path: string) => boolean }> = [
  { kind: "skill", test: (path) => /[/\\]SKILL\.md$/i.test(path) },
  { kind: "agent", test: (path) => /[/\\](?:agent|agents)[/\\][^/\\]+\.md$/i.test(path) },
  { kind: "plugin", test: (path) => /[/\\]plugin[/\\][^/\\]+\.(?:ts|js|mjs|cjs)$/i.test(path) },
  { kind: "instruction", test: (path) => /[/\\](?:AGENTS|CLAUDE|CONTEXT)\.md$/i.test(path) },
  { kind: "config", test: (path) => /opencode\.jsonc?$/i.test(path) },
]

/**
 * À quel artefact appartient un chemin, ou `undefined` si rien ne le concerne.
 *
 * L'ordre compte : `opencode.json` peut aussi être un fichier d'instruction pour rien, mais un
 * `SKILL.md` ne doit jamais être classé « instruction » — le premier motif gagne.
 */
export function classify(path: string): Kind | undefined {
  return PATTERNS.find((pattern) => pattern.test(path))?.kind
}

export interface DispatcherOptions {
  /** Regroupement des rafales (éditeur qui écrit en plusieurs fois). */
  debounceMs?: number
  /** Fenêtre pendant laquelle un même chemin ne redéclenche pas. */
  cooldownMs?: number
  now?: () => number
  /** Minuteries injectées : les tests les capturent au lieu d'attendre. */
  setTimeout?: (fn: () => void, ms: number) => unknown
  clearTimeout?: (handle: unknown) => void
  log?: (event: { level: "info" | "warn"; message: string; data?: Record<string, unknown> }) => void
}

export type Handler = (change: { kind: Kind; path: string }) => void

export interface Dispatcher {
  subscribe: (kind: Kind, handler: Handler) => () => void
  /** Enregistre un changement ; le lot part après le debounce. */
  notify: (path: string) => void
  /** Force l'envoi du lot en attente (tests, arrêt). */
  flush: () => void
  /** Abonnés par type, pour l'inventaire (CA7 : un propriétaire, des abonnés nommés). */
  subscribers: () => Record<Kind, number>
  stop: () => void
}

const DEFAULT_DEBOUNCE_MS = 300
const DEFAULT_COOLDOWN_MS = 1_000

/**
 * Un répartiteur. Les erreurs d'un abonné n'empêchent jamais les autres d'être servis : un
 * rechargement qui lève ne doit pas tuer le rechargement suivant.
 */
export function createDispatcher(options: DispatcherOptions = {}): Dispatcher {
  const debounceMs = options.debounceMs ?? DEFAULT_DEBOUNCE_MS
  const cooldownMs = options.cooldownMs ?? DEFAULT_COOLDOWN_MS
  const now = options.now ?? (() => Date.now())
  const schedule = options.setTimeout ?? ((fn, ms) => setTimeout(fn, ms))
  const unschedule = options.clearTimeout ?? ((handle) => clearTimeout(handle as ReturnType<typeof setTimeout>))
  const log = options.log ?? (() => {})

  const handlers = new Map<Kind, Set<Handler>>()
  const pending = new Map<string, { kind: Kind; path: string }>()
  const lastSeen = new Map<string, number>()
  let timer: unknown

  const emit = () => {
    timer = undefined
    const batch = [...pending.values()]
    pending.clear()
    if (batch.length === 0) return
    log({ level: "info", message: "hot-reload batch", data: { count: batch.length } })
    for (const change of batch) {
      for (const handler of handlers.get(change.kind) ?? []) {
        try {
          handler(change)
        } catch (error) {
          log({ level: "warn", message: "hot-reload handler failed", data: { path: change.path, error: String(error) } })
        }
      }
    }
  }

  const notify = (path: string) => {
    const kind = classify(path)
    // Un chemin non reconnu est ignoré : le propriétaire voit tout le dépôt, pas seulement le harnais.
    if (!kind) return
    const seen = lastSeen.get(path)
    const at = now()
    if (seen !== undefined && at - seen < cooldownMs) {
      log({ level: "info", message: "hot-reload cooldown", data: { path } })
      return
    }
    lastSeen.set(path, at)
    pending.set(path, { kind, path })
    if (timer === undefined) timer = schedule(emit, debounceMs)
  }

  return {
    subscribe(kind, handler) {
      const set = handlers.get(kind) ?? new Set<Handler>()
      set.add(handler)
      handlers.set(kind, set)
      return () => {
        set.delete(handler)
      }
    },
    notify,
    flush() {
      if (timer !== undefined) {
        unschedule(timer)
        timer = undefined
      }
      emit()
    },
    subscribers() {
      return {
        skill: handlers.get("skill")?.size ?? 0,
        agent: handlers.get("agent")?.size ?? 0,
        plugin: handlers.get("plugin")?.size ?? 0,
        config: handlers.get("config")?.size ?? 0,
        instruction: handlers.get("instruction")?.size ?? 0,
      }
    },
    stop() {
      if (timer !== undefined) {
        unschedule(timer)
        timer = undefined
      }
      pending.clear()
      handlers.clear()
    },
  }
}
