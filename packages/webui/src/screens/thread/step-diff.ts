import type { StepPart } from "../../domain/stream"

/**
 * Le **diff** d'une écriture : lignes ajoutées et supprimées (demande du 2026-11-08).
 *
 * La donnée existe déjà et n'était pas lue : relevé sur des `edit` réels,
 * `metadata.filediff = { file, patch, additions, deletions }` — `additions: 30, deletions: 0` sur une
 * édition, `32`/`6` sur une autre. C'est le seul chiffre qui dit **l'ampleur** d'une écriture ;
 * « edits thread.css » ne distingue pas un changement d'une ligne d'une réécriture de cinquante.
 *
 * Il vaut pour `edit` **et** pour `write` — la demande du 2026-11-08 les nomme tous les deux, et le
 * serveur envoie le même `filediff` dans les deux cas : une création affiche `+30` seul, une
 * réécriture affiche les deux compteurs.
 *
 * Deux refus, volontaires :
 *  - **rien pour un outil qui n'écrit pas** : `read` n'a pas de diff, et un `+0` partout serait du bruit ;
 *  - **rien quand les deux compteurs valent zéro** : le serveur les envoie parfois à zéro sur une
 *    écriture sans changement de ligne — afficher `+0 −0` serait un mensonge sur l'ampleur.
 *
 * Extrait de `step-identity.ts` le 2026-11-08 : le contrat de structure refuse un fichier de plus de
 * 250 lignes, et cette projection a son propre sujet — ce qu'une étape **compte**, pas ce qu'elle
 * **est**.
 */
export function stepDiff(
  step: Pick<StepPart, "tool" | "meta">,
): { added: number; removed: number } | undefined {
  const meta = step.meta
  if (!meta) return undefined
  if (!/edit|write|patch/.test(step.tool.toLowerCase())) return undefined
  const added = meta.additions ?? 0
  const removed = meta.deletions ?? 0
  if (added === 0 && removed === 0) return undefined
  return { added, removed }
}
