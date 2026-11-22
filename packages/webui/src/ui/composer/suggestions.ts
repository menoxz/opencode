import { createMemo, type Accessor } from "solid-js"
import { filterMentions, mentionState } from "../../domain/mention"
import { commandMatches, type CommandView } from "../../transport/commands"

/**
 * Les suggestions `@` (dossiers, fichiers) et `/` (commandes), dérivées de la saisie **sans DOM**.
 *
 * Extraites de `Composer.tsx` (`D-0027`) : le compositeur partagé a reçu un refus d'envoi et frôlait le
 * plafond de 250 lignes. Ce qui reste dans le composant est le geste (insérer, placer le curseur) ;
 * ici c'est la **lecture** de la saisie, qui ne dépend que de quatre accesseurs et se teste à part.
 *
 * Aucun plafond sur les commandes : les 209 du serveur tiennent dans une liste qui défile. Un plafond
 * posé *avant* le regroupement rendait un en-tête « Commands 1 » mensonger (mesuré le 2026-11-04).
 */
export function createSuggestions(input: {
  text: Accessor<string>
  cursor: Accessor<number | undefined>
  dismissedAt: Accessor<number | undefined>
  folders: () => readonly { name: string; path: string; kind: "file" | "directory" }[]
  commands: () => readonly CommandView[]
}) {
  /** Fermée à la position de curseur où l'utilisateur a cliqué ailleurs, rouverte dès qu'il retape. */
  const suggestClosed = () => input.dismissedAt() === (input.cursor() ?? 0)
  const mention = createMemo(() => mentionState(input.text().slice(0, input.cursor() ?? 0)))
  const slash = createMemo(() => {
    const match = /(?:^|\s)\/([\w-]*)$/.exec(input.text().slice(0, input.cursor() ?? 0))
    return match ? match[1] : undefined
  })

  const mentionMatches = createMemo(() => {
    if (suggestClosed()) return []
    const state = mention()
    return state ? filterMentions(input.folders(), state.query, 24) : []
  })
  const folderMatches = createMemo(() => mentionMatches().filter((entry) => entry.kind === "directory"))
  const fileMatches = createMemo(() => mentionMatches().filter((entry) => entry.kind === "file"))
  const commandMatchesList = createMemo(() => {
    const query = slash()
    return query === undefined || suggestClosed() ? [] : commandMatches([...input.commands()], query)
  })

  return { suggestClosed, mention, mentionMatches, folderMatches, fileMatches, commandMatchesList }
}
