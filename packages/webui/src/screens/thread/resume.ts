import type { RevertPoint } from "../../domain/stream"
import type { ThreadTurn } from "../../domain/thread"

/**
 * La **logique de frontière** d'une reprise — pure, sans transport ni rendu.
 *
 * Ce fichier existe pour une raison de couche : `Thread.tsx` et `ResumeBoundary.tsx` ne doivent ni
 * calculer un point de reprise, ni décider quels tours sont derrière la frontière. Ils reçoivent des
 * identifiants et un index ; le rendu décide de ce qu'il en fait.
 *
 * Règle tenue partout ici : **aucune fonction ne supprime ni ne filtre un tour**. Le fil garde ses
 * lignes, `revert` écrit un marqueur et rien d'autre (`docs/context/revert-api.md` F19–F27) ; une
 * fonction de ce fichier qui retirerait un tour ferait disparaître une ligne que le serveur a gardée.
 */

/**
 * Le point où reprendre : le message utilisateur à réutiliser, le tour interrompu et son étiquette.
 *
 * `messageID` est l'identifiant du **tour utilisateur** — c'est ce qu'attend `revertSession`, dont la
 * cible recule au dernier message utilisateur quand `partID` est absent (`revert.ts:103`). `turnID`
 * est le tour assistant interrompu : c'est la position de la frontière, pas une cible de reprise.
 */
export type ResumePoint = {
  messageID: string
  turnID: string
  label: string
}

/**
 * Ce qui place la frontière : un tour précis (`turnID`), ou l'ensemble des tours marqués par un
 * `revert` (`revert`). Les deux cas sont ceux du rendu — après une interruption, et après un retour
 * arrière.
 */
export type BoundaryPoint = { turnID?: string; revert?: RevertPoint }

/** Au-delà, l'étiquette d'une frontière n'est plus lue : elle est coupée, pas repliée. */
const LABEL_MAX = 120

/**
 * L'étiquette d'une frontière : la **première ligne non vide** du message utilisateur, bornée.
 *
 * Une frontière se lit en une ligne ; le texte complet du message est déjà dans le fil, juste
 * au-dessus. Reprendre le premier paragraphe entier redonnerait un pavé pour dire « ici ».
 */
function label(text: string): string {
  const line = text
    .split("\n")
    .map((entry) => entry.trim())
    .find((entry) => entry.length > 0)
  if (!line) return ""
  return line.length > LABEL_MAX ? `${line.slice(0, LABEL_MAX - 1)}…` : line
}

/**
 * Le point de reprise d'un fil interrompu : le tour assistant `interruptedAt`, puis le **dernier tour
 * utilisateur avant lui**.
 *
 * `undefined` quand il n'y a rien à désigner — interruption inconnue, tour interrompu qui n'est pas
 * un tour assistant, ou aucun tour utilisateur avant lui. Un point fabriqué à partir de rien ferait
 * proposer une reprise qui ne désigne aucun message : c'est le serveur qui refuserait, et l'écran
 * aurait déjà menti.
 */
export function resumePoint(turns: readonly ThreadTurn[], interruptedAt?: string): ResumePoint | undefined {
  const target = interruptedAt?.trim()
  if (!target) return undefined

  const index = turns.findIndex((turn) => turn.id === target && turn.role === "assistant")
  if (index < 0) return undefined

  for (let cursor = index - 1; cursor >= 0; cursor--) {
    const turn = turns[cursor]
    if (turn.role !== "user") continue
    return { messageID: turn.id, turnID: target, label: label(turn.text) }
  }
  return undefined
}

/**
 * Les tours situés **au point de reprise ou après** — ceux qu'un retour arrière concerne.
 *
 * La comparaison est celle du serveur : `msg.info.id >= revert.messageID` (`revert.ts:222`). Les
 * identifiants de message sont croissants, donc l'ordre lexicographique est l'ordre du fil ; comparer
 * par index dans `turns` donnerait un autre résultat dès qu'un tour est fusionné (les messages
 * consécutifs d'assistant le sont, `domain/thread.ts:202-224`).
 *
 * `partID` ne change rien ici : une partie n'est pas un tour, et la frontière se lit à l'échelle du
 * message. Le rendre visible est le travail du rendu, pas de cette fonction.
 */
export function revertedTurns(turns: readonly ThreadTurn[], revert?: RevertPoint): Set<string> {
  const marked = new Set<string>()
  const from = revert?.messageID.trim()
  if (!from) return marked
  for (const turn of turns) if (turn.id >= from) marked.add(turn.id)
  return marked
}

/**
 * L'index auquel insérer la frontière — c'est-à-dire **après** le tour qu'elle suit.
 *
 * `-1` quand il n'y a pas de frontière à placer : aucun point, un `turnID` absent du fil, ou un
 * `revert` qui ne marque aucun tour. Un index égal à `turns.length` est valide : la frontière se pose
 * alors après la dernière ligne.
 */
export function boundaryIndex(turns: readonly ThreadTurn[], point?: BoundaryPoint): number {
  if (!point) return -1

  const explicit = point.turnID?.trim()
  if (explicit) {
    const index = turns.findIndex((turn) => turn.id === explicit)
    return index < 0 ? -1 : index + 1
  }

  if (!point.revert) return -1
  const marked = revertedTurns(turns, point.revert)
  let last = -1
  turns.forEach((turn, index) => {
    if (marked.has(turn.id)) last = index
  })
  return last < 0 ? -1 : last + 1
}
