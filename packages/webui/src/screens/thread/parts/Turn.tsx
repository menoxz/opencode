import { Show, createMemo } from "solid-js"
import type { ThreadTurn } from "../../../domain/thread"
import { TraceList } from "./TraceList"
import { TurnUser } from "./TurnUser"

/**
 * `Turn` — un message du fil, rendu **à plat** dans l'ordre du serveur.
 *
 * **Ce que ce composant ne fait plus**, et c'est la simplification demandée le 2026-11-08 : il n'y a
 * plus de bloc de trajectoire à déplier (mesuré : 784 sur ~1 000 n'auraient contenu qu'une ligne), plus
 * de découpage en sections, plus de règle de placement pour les textes. Raisonnements, outils et textes
 * bruts sont affichés dans l'ordre où ils arrivent, chacun à sa ligne.
 *
 * Ce qui reste : l'ordre est celui des entrées, et c'est tout. Un texte qui annonce une action apparaît
 * donc avant elle — comme le serveur l'émet — et un texte de conclusion après elle. Aucun tri, aucun
 * regroupement : ce qu'on lit est ce qui s'est passé.
 *
 * Le raisonnement reste **fermé par défaut** : c'est un brouillon, il double la longueur du tour, et son
 * en-tête (`thinking` + arc) dit qu'il travaille sans occuper l'écran.
 */
export function Turn(props: {
  turn: ThreadTurn | (() => ThreadTurn)
  now?: () => number
  /** Conservé pour l'API de `TurnList` ; sans pli, il n'y a plus d'ouverture à piloter. */
  sessionRunning?: boolean
}) {
  /** La ligne reçoit tantôt un tour, tantôt un accesseur : `TurnList` en fournit un pour que le nœud
   *  survive aux mises à jour, un test ou un usage isolé peut fournir une valeur. */
  const view = (): ThreadTurn => (typeof props.turn === "function" ? props.turn() : props.turn)

  // Un tour utilisateur a sa propre identité : trace d'une demande déjà envoyée, en lecture, sans
  // séquence. Il délègue au lieu de multiplier les `Show` négatifs ici.
  if (view().role === "user") return <TurnUser text={view().text} at={view().at} />

  const streaming = createMemo(() => view().streaming)

  return (
    <article class="turn" classList={{ "is-live": streaming() }}>
      <Show when={streaming()}>
        <header class="turn-head">
          <span class="turn-live" aria-hidden="true" />
        </header>
      </Show>

      <TraceList entries={view().entries} now={props.now} streaming={streaming()} />
    </article>
  )
}
