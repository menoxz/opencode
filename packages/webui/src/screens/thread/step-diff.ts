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
  step: Pick<StepPart, "tool" | "meta" | "input">,
): { added: number; removed: number } | undefined {
  if (!/edit|write|patch/.test(step.tool.toLowerCase())) return undefined
  const meta = step.meta
  let added = meta?.additions ?? 0
  let removed = meta?.deletions ?? 0
  /**
   * Repli sur le **texte du patch** quand le serveur n'envoie pas de compteurs.
   *
   * `apply_patch` est dans le périmètre de la demande mais ne figure dans aucun schéma d'outil de ce
   * serveur (mesuré : 0 appel, 0 occurrence dans `GET /doc`) : on ne peut donc pas affirmer qu'il
   * envoie `filediff`. Ce qu'il envoie à coup sûr, c'est son patch en entrée — et un diff unifié se
   * compte sans ambiguïté. Le compteur du serveur garde la priorité : une mesure ne s'écrase pas par
   * une déduction.
   */
  if (added === 0 && removed === 0) {
    const counted = countPatch(step.input)
    if (counted) {
      added = counted.added
      removed = counted.removed
    }
  }
  if (added === 0 && removed === 0) return undefined
  return { added, removed }
}

/**
 * Compte les lignes d'un diff unifié : `+` ajoute, `-` retire.
 *
 * Les en-têtes (`+++ fichier`, `--- fichier`) ne sont **pas** des lignes de contenu : les compter
 * ajouterait un ajout et un retrait à chaque fichier du patch, donc un `+1 −1` fantôme partout.
 */
function countPatch(input: string | undefined): { added: number; removed: number } | undefined {
  if (!input || input.length === 0) return undefined
  let added = 0
  let removed = 0
  for (const line of input.split(/\r?\n/)) {
    if (line.startsWith("+++") || line.startsWith("---")) continue
    if (line.startsWith("+")) added++
    else if (line.startsWith("-")) removed++
  }
  return added === 0 && removed === 0 ? undefined : { added, removed }
}
