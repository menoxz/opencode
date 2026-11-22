import { Show, createContext, createMemo, useContext } from "solid-js"
import type { ThreadTurn } from "../../../domain/thread"
import { threadCopy } from "../model"
import { TraceList } from "./TraceList"
import { TurnFoot } from "./TurnFoot"
import { TurnUser } from "./TurnUser"

/**
 * La **fraîcheur** d'un nœud : a-t-il déjà été montré dans ce fil ?
 *
 * La fenêtre (`TurnWindow`) démonte les tours hors écran et les remonte au retour ; une animation posée
 * sur la classe du tour rejouait donc à chaque remontage, et le contenu du fil semblait disparaître puis
 * réapparaître pendant le défilement (D-0009, M1). La réponse n'est pas un état de rendu mais une
 * question — « cet identifiant a-t-il déjà été vu ? » —, **consommée une fois**, à la création du nœud :
 * relue à chaque rendu, elle retirerait la classe au milieu du fondu.
 *
 * Elle passe par un contexte et non par une prop : l'intermédiaire (`TurnList`) est hors du périmètre
 * d'écriture de ce correctif. Le fournisseur est `TurnWindow`, qui possède les ensembles. Sans
 * fournisseur — montage isolé d'un test ou d'un aperçu —, tout est frais : un nœud monté à la main est
 * neuf par définition, et c'est le comportement d'avant.
 */
export type Freshness = {
  /** Vrai la **première** fois qu'un tour entre dans la fenêtre, faux à chaque remontage. */
  turn: (id: string) => boolean
  /** Vrai la **première** fois qu'une part est rendue, faux quand son tour la remonte. */
  part: (key: string) => boolean
}

export const freshnessContext = createContext<Freshness>({ turn: () => true, part: () => true })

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
  /** Quelque chose travaille dans la session : le dernier tour n'est alors pas terminé. */
  sessionRunning?: boolean
  /** Ce tour est le dernier du fil : le seul qui puisse encore s'allonger. */
  last?: boolean
  /** Ce tour est au point de reprise d'un retour arrière, ou après lui (ADR-017 §H L4b). */
  reverted?: boolean
  /** La clé du seul indicateur vivant de la session — voir `StepLine.liveId`, même contrat. */
  liveId?: string
  /**
   * Ce tour est celui que l'interruption a **coupé** (D-0017). Rien n'est effacé : le tour cesse
   * d'animer, ses lignes encore en cours disent `Stopped`, et sa part déjà finie garde son état réel.
   */
  interrupted?: boolean
}) {
  /** La ligne reçoit tantôt un tour, tantôt un accesseur : `TurnList` en fournit un pour que le nœud
   *  survive aux mises à jour, un test ou un usage isolé peut fournir une valeur. */
  const view = (): ThreadTurn => (typeof props.turn === "function" ? props.turn() : props.turn)

  /**
   * Consommée **au montage**, une seule fois : c'est le montage qui distingue un tour neuf d'un tour
   * remonté par la fenêtre, pas un rendu. La valeur est donc figée pour la vie de ce nœud.
   */
  const freshness = useContext(freshnessContext)
  const firstSeen = freshness.turn(view().id)
  /** Une part est neuve si elle n'a jamais été rendue : la question est posée à `TraceList`, par clé. */
  const freshPart = (key: string) => freshness.part(key)

  // Un tour utilisateur a sa propre identité : trace d'une demande déjà envoyée, en lecture, sans
  // séquence. Il délègue au lieu de multiplier les `Show` négatifs ici. Le marquage d'un retour arrière
  // le suit : c'est le prompt lui-même que la reprise vise, pas seulement sa réponse.
  if (view().role === "user")
    return <TurnUser id={view().id} text={view().text} at={view().at} reverted={props.reverted} fresh={firstSeen} />

  const streaming = createMemo(() => view().streaming)
  /**
   * L'abandon **lu sur le message** (D-0019). `props.interrupted` vient du geste local
   * (`interruptedAt`), qui vit dans l'état de session : un rechargement le perd, et le tour relu
   * redevenait ordinaire — la ligne terminalisée s'affichait `done`. Le message, lui, porte encore
   * `MessageAbortedError` après un refetch.
   */
  const aborted = () => view().aborted === true
  /** Le tour ne travaille plus s'il a été interrompu : même un pas resté `running` côté serveur. */
  const live = createMemo(() => streaming() && !props.interrupted && !aborted())
  /** L'interruption tient du geste ou du message : les deux disent la même chose, une seule survit. */
  const interrupted = () => props.interrupted === true || aborted()
  /** Marqué comme derrière la frontière d'un retour arrière — sans jamais quitter le fil. */
  const marked = () => props.reverted === true

  /**
   * Un tour de **compaction** ne s'affiche pas : le texte est le résumé que le serveur a substitué au
   * contexte, pas une réponse au fil. En clair, il noie la conversation sous un pavé sans interlocuteur
   * (relevé du 2026-11-08, demande : « ne l'afficher que quand l'utilisateur a décidé d'aller le lire »).
   *
   * Le pli est un `<details>` **fermé**, pas un état local : il est modifié par le navigateur, reste
   * ouvert si on le laisse ouvert, survit à un rendu du stream et se pilote au clavier et au lecteur
   * d'écran sans une ligne de JavaScript. Le résumé du pli dit ce qu'il cache et son volume, pour qu'on
   * sache ce qu'on ouvre avant de l'ouvrir.
   */
  if (view().compaction) {
    const characters = createMemo(() => view().text.length.toLocaleString("en"))
    return (
      <article class="turn is-compaction" classList={{ "is-reverted": marked(), "is-fresh": firstSeen }}>
        <Show when={marked()}>
          <p class="turn-reverted">Reverted</p>
        </Show>
        <details class="turn-fold">
          <summary class="turn-fold-head">
            <span class="turn-fold-label">Context summarized</span>
            <span class="turn-fold-count">{characters()} characters</span>
          </summary>
          <div class="turn-fold-body">
            <TraceList entries={view().entries} now={props.now} streaming={false} interrupted={false} liveId={props.liveId} fresh={freshPart} />
          </div>
        </details>
      </article>
    )
  }

  return (
    <article
      class="turn"
      data-turn-id={view().id}
      classList={{ "is-live": live(), "is-reverted": marked(), "is-fresh": firstSeen }}
    >
      {/* Un tour rétabli garde son texte : le mot dit d'où il vient, rien n'est retiré du fil. */}
      <Show when={marked()}>
        <p class="turn-reverted">Reverted</p>
      </Show>

      <Show when={live()}>
        <header class="turn-head">
          <span class="turn-live" aria-hidden="true" />
        </header>
      </Show>

      {/* Un abandon n'est pas un échec : le message porte une erreur, mais rien n'a raté — le tour a
          été coupé sur ordre. La ligne n'apparaît donc pas (D-0019). La condition rend le **texte** ou
          rien : `error && !aborted()` vaudrait `true` et le paragraphe se rendrait vide. */}
      <Show when={aborted() ? undefined : view().error}>
        {(failure) => <p class="thread-error">{failure()}</p>}
      </Show>

      <TraceList entries={view().entries} now={props.now} streaming={live()} interrupted={interrupted()} liveId={props.liveId} fresh={freshPart} />

      {/* Le pied n'apparaît que sur une session **au repos** (correctif du 2026-11-11, deuxième mesure).
          `done` ne suffit pas et ne suffira pas : le serveur date la fin d'un message même quand la
          réponse continue dans le message suivant — la capture montre le pied entre deux blocs d'une
          réponse en cours. Deux conditions ensemble : ce message est daté fini, et **rien ne travaille**
          dans la session. Tant que la session produit, aucun pied nulle part ; au repos, tous les
          messages finis portent le leur. */}
      {/* Un tour abandonné n'a pas de pied : la réponse n'a pas été rendue, et la copie proposerait un
          texte tronqué comme s'il était fini (D-0019). */}
      <Show when={view().done && !aborted() && !(props.last === true && props.sessionRunning === true)}>
        <TurnFoot text={view().text} label={threadCopy().copyAnswer} at={view().at} />
      </Show>
    </article>
  )
}
