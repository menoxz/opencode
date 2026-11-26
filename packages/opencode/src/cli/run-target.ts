/**
 * Où le CLI exécute son tour : sur le serveur déjà vivant, ou dans son propre processus.
 *
 * Le défaut historique de `cli`/`run` était le **serveur embarqué** : le client fabriquait un SDK
 * dont le `fetch` appelait `Server.Default().app.fetch()` en mémoire (`cli/cmd/run.ts`). C'est
 * exactement le chemin que l'architecture headless a supprimé côté TUI
 * (`docs/architecture/headless-sessions/02-ARCHITECTURE.md`), et il restait ici : deux moteurs
 * pouvaient ouvrir la même base et les mêmes instances. La règle est donc inversée — **si un
 * serveur local répond, on s'y attache** — avec trois échappatoires explicites :
 *
 * - `--attach <url>` : choix de l'utilisateur, prioritaire ;
 * - `--no-attach` : force le mode embarqué, pour un script isolé ou un canal sans serveur ;
 * - `OPENCODE_NO_AUTO_ATTACH=1` : même effet, sans changer la ligne de commande.
 *
 * Le repli est **toujours** le comportement d'avant : une sonde muette rend `local`, jamais une
 * erreur. Une sonde est bornée à 400 ms et mémoïsée pour la durée du processus, parce que la
 * décision est prise deux fois (chargement d'instance par `effect-cmd.ts`, puis handler) et que les
 * deux doivent voir la même réponse.
 */

export const NO_AUTO_ATTACH_ENV = "OPENCODE_NO_AUTO_ATTACH"

export type RunTarget = { kind: "attach"; url: string } | { kind: "local" }

export interface RunTargetInput {
  /**
   * `--attach <url>` explicite. `false` est la négation yargs `--no-attach` (mesuré le 2026-11-26 :
   * yargs transforme `--no-attach` en `attach: false`, même si une option `no-attach` est déclarée).
   */
  attach?: string | false
  env?: NodeJS.ProcessEnv
  /** URL du serveur local du canal courant (4096 installé, 4097 sources). */
  localURL: string
  /** Résultat de la sonde `/global/health` sur `localURL`. */
  reachable: boolean
}

function truthy(value: string | undefined): boolean {
  if (value === undefined) return false
  const normalized = value.trim().toLowerCase()
  return normalized === "1" || normalized === "true"
}

function normalizeURL(value: string): string | undefined {
  const trimmed = value.trim().replace(/\/+$/, "")
  return trimmed.length > 0 ? trimmed : undefined
}

/**
 * Décision pure, dans cet ordre : explicite, puis refus explicite, puis sonde, puis repli local.
 * Aucun autre signal n'entre dans la décision — pas d'état de fichier, pas de port supposé.
 */
export function resolveRunTarget(input: RunTargetInput): RunTarget {
  if (typeof input.attach === "string") {
    const explicit = normalizeURL(input.attach)
    if (explicit) return { kind: "attach", url: explicit }
  }
  if (input.attach === false) return { kind: "local" }
  if (truthy((input.env ?? process.env)[NO_AUTO_ATTACH_ENV])) return { kind: "local" }
  if (input.reachable) return { kind: "attach", url: normalizeURL(input.localURL) ?? input.localURL }
  return { kind: "local" }
}

const probes = new Map<string, Promise<boolean>>()

/**
 * Sonde `/global/health`, sans exception : muet, refusé, expiré ou non-JSON rendent `false`.
 * La réponse est mémoïsée — un seul état par processus, comme la décision qu'elle sert.
 */
export function probeLocalServer(url: string, timeoutMs = 400): Promise<boolean> {
  const key = normalizeURL(url) ?? url
  const cached = probes.get(key)
  if (cached) return cached
  const probe = fetch(`${key}/global/health`, { signal: AbortSignal.timeout(timeoutMs) }).then(
    (response) => response.ok,
    () => false,
  )
  probes.set(key, probe)
  return probe
}

/** Réservé aux tests : la mémoïsation est un état de processus, pas un cache longue durée. */
export function resetProbeCache(): void {
  probes.clear()
}

export * as RunTarget from "./run-target"
