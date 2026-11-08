/**
 * Les **compteurs de domaine** d'une sortie d'outil, extraits de `state.metadata` du serveur.
 *
 * Pourquoi un fichier : la projection (`stream.ts`) sait aplatir un message, pas décider ce qu'un
 * domaine doit montrer. Or chaque outil envoie ses propres champs — mesuré le 2026-11-07 sur une
 * session réelle (`GET /session/{id}/message`) :
 *
 * | outil | champs réellement envoyés | unité vérifiée |
 * |---|---|---|
 * | `bash` | `exit`, `bytes`, `truncated`, `outputPath`, `durationMs` | code de sortie, octets |
 * | `glob` | `count`, `truncated` | fichiers trouvés (100 = plafonné) |
 * | `write` | `exists`, `filepath`, `diagnostics` | le fichier existait déjà, ou non |
 * | `inspect_batch` | `actions`, `failed`, `empty`, `rounds`, `capped` | sous-actions |
 * | `question` | `answers` | réponses rendues |
 *
 * **Ce qui n'est pas pris, et pourquoi** : `read` envoie `loaded` et `preview` — mesuré, `loaded` est
 * un **tableau** et `preview` est le **début du contenu**, pas un booléen. Ce ne sont pas des
 * compteurs : les lire comme tels afficherait `0` ou un objet à la place d'un nombre. Le domaine
 * `read` se rend donc sans métrique, ce qui est exact.
 *
 * Ces champs étaient **jetés** par la projection : le fil ne pouvait rendre chaque domaine que comme
 * du texte générique. Ce module les conserve sans rien interpréter — l'interprétation est dans
 * `screens/thread/step-identity.ts`.
 */

export type StepMeta = {
  /** Code de sortie d'un `bash`/`shell`. 0 est une information ; son absence aussi. */
  exit?: number
  /** Octets produits, avant troncature. */
  bytes?: number
  /** La sortie a été coupée : ce qui est affiché n'est pas tout. */
  truncated?: boolean
  /** Nombre d'éléments trouvés (`glob`, `grep`). */
  count?: number
  /** Le fichier existait déjà : c'est la différence entre créer et écraser. */
  exists?: boolean
  /** Chemin écrit, tel que le serveur le voit. */
  filepath?: string
  /** Actions exécutées par un `inspect_batch`. */
  actions?: number
  /** Sous-actions en échec dans un lot. */
  failed?: number
  /** Sous-actions sans résultat dans un lot : ce n'est pas un échec. */
  empty?: number
  /** Tours du DAG (regroupements séquentiels). */
  rounds?: number
  /** Actions plafonnées par le budget du lot. */
  capped?: number
  /** Réponses rendues par un `question`. */
  answers?: number
  /** Lignes ajoutées par une écriture, telles que le serveur les compte (`filediff.additions`). */
  additions?: number
  /** Lignes supprimées par une écriture (`filediff.deletions`). */
  deletions?: number
  /** Emplacement de la sortie complète quand elle a été tronquée. */
  outputPath?: string
}

function num(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined
}

function bool(value: unknown): boolean | undefined {
  return typeof value === "boolean" ? value : undefined
}

function str(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined
}

/**
 * Lit les compteurs, et **rien d'autre** : un champ absent reste absent. C'est la différence entre
 * « le serveur n'a pas dit combien il y en a » et « il y en a zéro », et un rendu qui les confond
 * affiche « 0 fichier » là où il ne sait rien.
 */
export function stepMeta(raw: unknown): StepMeta | undefined {
  if (!raw || typeof raw !== "object") return undefined
  const value = raw as Record<string, unknown>
  // Les compteurs de lignes vivent dans un sous-objet, pas à la racine (relevé sur des `edit` réels :
  // `metadata.filediff = { file, patch, additions, deletions }`). Les lire à la racine rendrait
  // toujours `undefined`, ce qui est exactement le genre de champ qu'on croit projeté et qui ne l'est pas.
  const filediff =
    value.filediff && typeof value.filediff === "object" ? (value.filediff as Record<string, unknown>) : undefined

  const meta: StepMeta = {
    exit: num(value.exit),
    bytes: num(value.bytes),
    truncated: bool(value.truncated),
    count: num(value.count),
    exists: bool(value.exists),
    filepath: str(value.filepath),
    actions: num(value.actions),
    failed: num(value.failed),
    empty: num(value.empty),
    rounds: num(value.rounds),
    capped: num(value.capped),
    answers: num(value.answers),
    additions: num(filediff?.additions),
    deletions: num(filediff?.deletions),
    outputPath: str(value.outputPath),
  }

  const kept = Object.entries(meta).filter(([, entry]) => entry !== undefined)
  return kept.length === 0 ? undefined : (Object.fromEntries(kept) as StepMeta)
}

/**
 * Les lignes **ajoutées** d'un `write`, comptées depuis son entrée.
 *
 * Mesuré le 2026-11-08 : `write` n'envoie **aucun** `filediff` — ses métadonnées se limitent à
 * `diagnostics`, `diagnosticsTruncated`, `filepath`, `exists`, `truncated`. Les compteurs d'`edit`
 * n'existent donc pas ici ; en revanche le contenu écrit est dans l'entrée
 * (`input = { filePath, content }`, relevé sur deux écritures réelles : 15 et 40 lignes). Le nombre de
 * lignes ajoutées s'en déduit **exactement**.
 *
 * Les lignes supprimées, elles, restent inconnues : le serveur ne dit pas ce que le fichier contenait
 * avant. On n'affiche donc que `+N` pour une écriture, jamais un `−0` inventé.
 */
export function inputAdditions(tool: string, raw: unknown): number | undefined {
  if (tool.toLowerCase() !== "write") return undefined
  if (!raw || typeof raw !== "object") return undefined
  const content = (raw as Record<string, unknown>).content
  if (typeof content !== "string") return undefined
  return content.split(/\r?\n/).length
}
