import { CliDefaultCommand } from "./default-command"

/**
 * Les invocations que le mode source relance sous `bun --watch`.
 *
 * Mesuré le 2026-11-18 : **tout** était relancé, le TUI compris. Chaque édition des sources tuait donc
 * le client en pleine session (trace : `attach.ts` écrit à 18:45:59, TUI relancée à 18:46:00). C'est le
 * **serveur** qui doit recharger — il détient les sessions, et le recharger ne ferme pas le client. Le
 * TUI n'est jamais relancé : refermer la fenêtre de l'utilisateur n'est pas un rechargement.
 *
 * `daemon` garde son comportement existant (supervision en mode source) ; `serve` est le serveur local
 * explicite, celui qu'on peut recharger sans perdre le client qui s'y rattache ensuite.
 */
const WATCHED = new Set(["serve", "daemon"])

/** Vrai si la ligne désigne une commande qui doit vivre sous `bun --watch`. */
export function watches(argv: readonly string[]): boolean {
  const command = CliDefaultCommand.commandToken(argv)
  return command !== undefined && WATCHED.has(command)
}

export * as DevWatch from "./dev-watch"
