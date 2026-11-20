import { Show } from "solid-js"
import { Button } from "../../../ui/button"

/**
 * `ResumeBoundary` — la frontière de reprise, posée **après le dernier tour** du fil.
 *
 * Elle n'existe que dans deux situations, et l'écran les distingue par sa copie, pas par sa forme :
 *  - une réponse a été arrêtée : la sortie partielle est gardée, on peut reprendre ou revenir au prompt ;
 *  - un retour arrière est posé : les tours concernés restent affichés et marqués, on peut restaurer.
 *
 * Trois choses que ce composant ne fait pas, volontairement :
 *  - il ne **supprime** rien : la frontière écrit un marqueur, le fil garde ses lignes ;
 *  - il ne se ferme pas par `Échap` : ce n'est pas un tiroir, c'est une ligne du fil ;
 *  - il n'annonce pas un effet avant la réponse du serveur : les gestes sont muets, l'écran parle quand
 *    l'appel a rendu (ou a échoué, avec le message exact).
 *
 * `data-resume` porte l'identifiant du message que les gestes visent : il est lisible par un test et par
 * l'inspection, et il ne coûte aucun caractère visible.
 */

/** La copie de la frontière. Anglaise, sans jargon : ni « revert », ni identifiant à l'écran. */
const COPY = {
  kept: "Output kept — continue, or undo to this point.",
  reverted: "Reverted to this point.",
  resume: "Continue",
  undo: "Undo",
  restore: "Restore",
}

export function ResumeBoundary(props: {
  /** Le message visé par les gestes — l'identifiant du tour utilisateur à reprendre. */
  messageID: string
  /** Vrai quand un retour arrière est posé : la copie change, `Restore` remplace `Undo`. */
  reverted: boolean
  /** Un appel est en cours : les trois gestes sont indisponibles, un seul part à la fois. */
  busy?: boolean
  onContinue: () => void
  onUndo: () => void
  onRestore: () => void
}) {
  return (
    <div class="resume-boundary" data-resume={props.messageID} role="status">
      <p class="resume-boundary-text">{props.reverted ? COPY.reverted : COPY.kept}</p>

      <div class="resume-boundary-actions">
        <Button variant="quiet" disabled={props.busy} onClick={() => props.onContinue()}>
          {COPY.resume}
        </Button>
        <Show
          when={props.reverted}
          fallback={
            <Button variant="quiet" disabled={props.busy} onClick={() => props.onUndo()}>
              {COPY.undo}
            </Button>
          }
        >
          <Button variant="quiet" disabled={props.busy} onClick={() => props.onRestore()}>
            {COPY.restore}
          </Button>
        </Show>
      </div>
    </div>
  )
}
