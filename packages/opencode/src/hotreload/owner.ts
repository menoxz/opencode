/**
 * Propriétaire unique du rechargement de config du harnais.
 *
 * Avant ce module, quatre mécanismes observaient les mêmes fichiers : le service `HotReload` (aucun
 * consommateur), un `fs.watch` posé dans chaque registre (`skill`, `agent`, `mcp`), le file-watcher
 * du démon (qui écrit des tâches, pas des invalidations) et le respawn `bun --watch` du mode source.
 * Résultat : aucune autorité, quatre façons de rater un changement, et un rechargement qui se
 * re-déclenche lui-même (313 reloads en 8 min, mesuré le 2026-10-23).
 *
 * Ce module est le **seul** à posséder des `fs.watch`. Les registres ne les créent plus : ils
 * s'abonnent (`subscribe`) et déclarent les dossiers à surveiller (`watch`). Le tri des chemins, le
 * regroupement des rafales et l'étouffement des ré-émissions vivent dans `dispatch.ts`.
 *
 * Cycle de vie : **indépendant d'`InstanceState`**. C'est la correction du bloquant B4 de la revue :
 * `FileWatcher` monte son état dans `InstanceState`, donc un serveur au repos — aucune instance
 * ouverte, exactement le cas headless — n'observait plus rien. Ici l'unique instance vit au niveau du
 * processus ; `stop()` n'existe que pour les tests et l'arrêt propre.
 */
import * as fs from "node:fs"
import * as path from "node:path"
import * as Log from "@opencode-ai/core/util/log"
import { createDispatcher, type Dispatcher, type Handler, type Kind } from "./dispatch"

const log = Log.create({ service: "hotreload.owner" })

export interface Owner extends Dispatcher {
  /** Surveille des dossiers (idempotent : un dossier déjà surveillé n'est pas ré-ouvert). */
  watch: (dirs: readonly string[]) => void
  /** Arrête la surveillance de dossiers qui ne sont plus pertinents. */
  unwatch: (dirs: readonly string[]) => void
  /** Dossiers effectivement surveillés, triés (inventaire de CA7). */
  watched: () => string[]
}

export interface OwnerOptions {
  debounceMs?: number
  cooldownMs?: number
  /** Injectable pour les tests : par défaut `fs.watch`. */
  watchFactory?: (dir: string, onEvent: (filename: string | null) => void) => fs.FSWatcher
}

const DEFAULT_DEBOUNCE_MS = 300
const DEFAULT_COOLDOWN_MS = 1_000

/**
 * Un `fs.watch` par dossier, **non récursif** par défaut.
 *
 * La récursivité n'est pas une préférence : quand un dossier est surveillé récursivement, une
 * modification de `<root>/skills/<nom>/SKILL.md` arrive sous la forme du seul premier niveau
 * (`skills`), donc sans chemin de fichier exploitable — mesuré le 2026-10-18, les skills ne se
 * rechargeaient jamais. Les appelants ajoutent donc explicitement les sous-dossiers utiles.
 */
function defaultWatchFactory(dir: string, onEvent: (filename: string | null) => void): fs.FSWatcher {
  return fs.watch(dir, { recursive: false }, (_event, filename) => onEvent(filename ? filename.toString() : null))
}

export function createOwner(options: OwnerOptions = {}): Owner {
  const dispatcher = createDispatcher({
    debounceMs: options.debounceMs ?? DEFAULT_DEBOUNCE_MS,
    cooldownMs: options.cooldownMs ?? DEFAULT_COOLDOWN_MS,
  })
  const factory = options.watchFactory ?? defaultWatchFactory
  const watchers = new Map<string, fs.FSWatcher>()

  const watch = (dirs: readonly string[]) => {
    for (const dir of dirs) {
      if (watchers.has(dir)) continue
      if (!fs.existsSync(dir)) continue
      try {
        const watcher = factory(dir, (filename) => {
          if (!filename) return
          // Un événement de premier niveau peut désigner un dossier : les chemins de harnais
          // (`SKILL.md`, `*.md`, `opencode.json`) sont toujours des fichiers, le tri s'en charge.
          dispatcher.notify(path.join(dir, filename))
        })
        watchers.set(dir, watcher)
      } catch (error) {
        log.warn("cannot watch directory", { dir, error: String(error) })
      }
    }
    if (watchers.size > 0) log.info("hot-reload owner: watching", { dirs: watchers.size })
  }

  const unwatch = (dirs: readonly string[]) => {
    for (const dir of dirs) {
      const watcher = watchers.get(dir)
      if (!watcher) continue
      watcher.close()
      watchers.delete(dir)
    }
  }

  return {
    subscribe: (kind: Kind, handler: Handler) => dispatcher.subscribe(kind, handler),
    notify: dispatcher.notify,
    flush: dispatcher.flush,
    subscribers: dispatcher.subscribers,
    watch,
    unwatch,
    watched: () => [...watchers.keys()].sort(),
    stop: () => {
      unwatch([...watchers.keys()])
      dispatcher.stop()
    },
  }
}

let current: Owner | undefined

/** Le propriétaire du processus : un seul, créé à la première demande. */
export function owner(): Owner {
  if (!current) current = createOwner()
  return current
}

/**
 * Remplace le propriétaire courant — **tests uniquement** (ou arrêt propre suivi d'un redémarrage).
 * Rend la main sur l'ancien pour que l'appelant puisse l'arrêter explicitement.
 */
export function setOwner(next: Owner | undefined): Owner | undefined {
  const previous = current
  current = next
  return previous
}
