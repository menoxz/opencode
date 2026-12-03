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
 * s'abonnent (`subscribe`) et déclarent les dossiers à surveiller (`watch`, `watchTree`). Le tri des
 * chemins, le regroupement des rafales et l'étouffement des ré-émissions vivent dans `dispatch.ts`.
 *
 * Cycle de vie : **indépendant d'`InstanceState`**. C'est la correction du bloquant B4 de la revue :
 * `FileWatcher` monte son état dans `InstanceState`, donc un serveur au repos — aucune instance
 * ouverte, exactement le cas headless — n'observait plus rien. Ici l'unique instance vit au niveau du
 * processus, et `armProcessOwner()` l'arme au démarrage du serveur, sans attendre le premier client.
 */
import * as fs from "node:fs"
import * as path from "node:path"
import * as Log from "@opencode-ai/core/util/log"
import { createDispatcher, type Dispatcher, type Handler, type Kind } from "./dispatch"

const log = Log.create({ service: "hotreload.owner" })

export interface Owner extends Dispatcher {
  /** Surveille des dossiers (idempotent : un dossier déjà surveillé n'est pas ré-ouvert). */
  watch: (dirs: readonly string[]) => void
  /**
   * Surveille des dossiers **et leurs sous-dossiers existants**, d'un seul niveau.
   *
   * Nécessaire parce qu'un `fs.watch` non récursif ne voit que ses entrées de premier niveau : un
   * `SKILL.md` vit dans `skill/<nom>/SKILL.md`, donc surveiller `skill/` ne verrait que `<nom>` —
   * mesuré le 2026-10-18, puis de nouveau le 2026-11-18 sur la preuve CA6 (aucun lot déclenché).
   * Un sous-dossier créé après coup est armé à son tour, sans jamais recréer un watcher existant :
   * c'est la recréation qui avait produit 313 reloads en 8 minutes.
   */
  watchTree: (dirs: readonly string[]) => void
  /**
   * Relâche une référence prise par `watch`/`watchTree`. Le `fs.watch` n'est fermé que lorsque
   * plus personne ne le tient : deux registres (agent, MCP) partagent les mêmes dossiers, et fermer
   * au premier libéré aveuglerait le second. Sans cette libération, chaque instance disposée laissait
   * ses watchers derrière elle (mesuré le 2026-12-03 : 235 → 412 `fs.watch` en 4 h).
   */
  release: (dirs: readonly string[]) => void
  /** Arrête la surveillance de dossiers qui ne sont plus pertinents (force, sans référence). */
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

/**
 * Un `fs.watch` par dossier, **non récursif**.
 *
 * La récursivité n'est pas une préférence : quand un dossier est surveillé récursivement, une
 * modification de `<root>/skills/<nom>/SKILL.md` arrive sous la forme du seul premier niveau
 * (`skills`), donc sans chemin de fichier exploitable — mesuré le 2026-10-18, les skills ne se
 * rechargeaient jamais. Les appelants ajoutent donc explicitement les sous-dossiers utiles.
 */
function defaultWatchFactory(dir: string, onEvent: (filename: string | null) => void): fs.FSWatcher {
  return fs.watch(dir, { recursive: false }, (_event, filename) => onEvent(filename ?? null))
}

/** Sous-dossiers existants d'un dossier, un niveau. Un dossier illisible n'est pas une erreur. */
function childrenOf(dir: string): string[] {
  // `node_modules`, `.git` et `dist` sont écartés : surveiller l'arbre de dépendances d'un projet
  // faisait passer le propriétaire de 17 à 243 `fs.watch` (mesuré le 2026-11-18) pour zéro changement
  // de harnais — aucun `SKILL.md` ne vit là.
  const SKIP = new Set(["node_modules", ".git", "dist", ".turbo", ".next"])
  try {
    return fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && !SKIP.has(entry.name))
      .map((entry) => path.join(dir, entry.name))
  } catch {
    return []
  }
}

export function createOwner(options: OwnerOptions = {}): Owner {
  const dispatcher = createDispatcher({
    debounceMs: options.debounceMs,
    cooldownMs: options.cooldownMs,
    // Sans ce `log`, le répartiteur reste muet (son défaut est une fonction vide) : aucune preuve
    // observable d'un rechargement n'existait alors — mesuré le 2026-11-18 (0 lot journalisé).
    log: (event) => log[event.level](event.message, event.data),
  })
  const factory = options.watchFactory ?? defaultWatchFactory
  const watchers = new Map<string, fs.FSWatcher>()
  const counts = new Map<string, number>()
  /** Plafond de sécurité : au-delà, un dossier n'est plus armé et l'anomalie est nommée. */
  const MAX_WATCHERS = 256
  let warnedCap = false
  const refused = new Set<string>()
  let lastLogged = -1

  const watch = (dirs: readonly string[]) => {
    for (const dir of dirs) {
      if (watchers.has(dir)) {
        counts.set(dir, (counts.get(dir) ?? 1) + 1)
        continue
      }
      if (!fs.existsSync(dir)) continue
      if (watchers.size >= MAX_WATCHERS) {
        refused.add(dir)
        if (!warnedCap) {
          warnedCap = true
          log.warn("hot-reload owner: watcher cap reached", {
            dirs: watchers.size,
            cap: MAX_WATCHERS,
            refused: [...refused].slice(0, 20),
            refusedCount: refused.size,
          })
        }
        continue
      }
      try {
        const watcher = factory(dir, (filename) => {
          if (!filename) return
          // Un événement de premier niveau peut désigner un dossier : le tri par motif (`dispatch.ts`)
          // ignore ce qui n'est pas un fichier de harnais, et `watchTree` arme les nouveaux dossiers.
          const target = path.join(dir, filename)
          try {
            // N'armer un sous-dossier **automatiquement** que dans un conteneur de harnais
            // (`skill/`, `agent/`, `plugin/`). Auparavant, tout sous-dossier d'un projet ouvert
            // était armé à son tour : un arbre de travail profond montait à 512 `fs.watch`
            // (mesuré le 2026-12-03, avertissement de plafond sur un dossier de `rapport-validations`).
            if (fs.statSync(target).isDirectory() && isHarnessDirectory(target)) {
              watch([target])
            }
          } catch {
            // Entrée disparue entre l'événement et la lecture : rien à armer.
          }
          dispatcher.notify(target)
        })
        watchers.set(dir, watcher)
        counts.set(dir, 1)
      } catch (error) {
        log.warn("cannot watch directory", { dir, error: String(error) })
      }
    }
    // Ne journaliser qu'un changement de taille : un rafraîchissement qui ré-arme les mêmes dossiers
    // écrivait 10 lignes identiques par minute (mesuré le 2026-12-03, 250 Ko de journal en 4 h).
    if (watchers.size !== lastLogged && watchers.size > 0) {
      log.info("hot-reload owner: watching", {
        dirs: watchers.size,
        added: lastLogged < 0 ? watchers.size : Math.max(0, watchers.size - lastLogged),
      })
      lastLogged = watchers.size
    }
  }

  const close = (dir: string) => {
    const watcher = watchers.get(dir)
    if (!watcher) return
    watcher.close()
    watchers.delete(dir)
    counts.delete(dir)
    lastLogged = watchers.size
  }

  const release = (dirs: readonly string[]) => {
    for (const dir of dirs) {
      if (!watchers.has(dir)) continue
      const next = (counts.get(dir) ?? 1) - 1
      if (next <= 0) close(dir)
      else counts.set(dir, next)
    }
  }

  const unwatch = (dirs: readonly string[]) => {
    for (const dir of dirs) close(dir)
  }

  const watchTree = (dirs: readonly string[]) => {
    for (const dir of dirs) {
      watch([dir])
      watch(childrenOf(dir))
    }
  }

  return {
    subscribe: (kind: Kind, handler: Handler) => dispatcher.subscribe(kind, handler),
    notify: dispatcher.notify,
    flush: dispatcher.flush,
    subscribers: dispatcher.subscribers,
    watch,
    watchTree,
    release,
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

/** Les sous-dossiers de harnais d'une racine : c'est là que vivent skills, agents et plugins. */
const CONTAINERS = ["skill", "skills", "agent", "agents", "plugin", "plugins"]
const CONTAINER_SET = new Set(CONTAINERS)

/** Le dossier appartient-il à un conteneur de harnais (par un de ses segments de chemin) ? */
export function isHarnessDirectory(dir: string): boolean {
  return path
    .resolve(dir)
    .split(path.sep)
    .some((segment) => CONTAINER_SET.has(segment))
}

/**
 * Arme le propriétaire **au démarrage du serveur**, sans attendre le premier client.
 *
 * Sans cet appel, l'observation dépendait du premier usage d'un registre : un serveur headless au
 * repos, ou un `SKILL.md` déposé avant toute requête, n'étaient jamais vus (mesuré : la preuve CA6
 * ne déclenchait aucun lot, un seul dossier surveillé). Les racines couvertes sont celles du harnais
 * global (`~/.config/opencode`) et du projet courant.
 */
export function armProcessOwner(input: { directory?: string; configDirectory?: string } = {}): Owner {
  const hot = owner()
  const directory = input.directory ?? process.cwd()
  const roots = [input.configDirectory, path.join(directory, ".opencode")].filter(
    (value): value is string => typeof value === "string" && value.length > 0,
  )
  // Le dossier de projet est surveillé **lui-même, sans ses enfants** : c'est ce qui permet de voir un
  // `.opencode` créé après le démarrage. Descendre dans ses sous-dossiers (`src`, `test`…) montait à
  // 238 `fs.watch` pour zéro fichier de harnais (mesuré le 2026-11-18) : les enfants utiles sont les
  // conteneurs de harnais, listés explicitement sous chaque racine.
  hot.watch([directory])
  hot.watchTree(roots.flatMap((root) => [root, ...CONTAINERS.map((name) => path.join(root, name))]))
  return hot
}
