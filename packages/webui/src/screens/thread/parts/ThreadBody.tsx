import { For, Show, createEffect, createMemo, on, onCleanup, onMount } from "solid-js"
import type { ChatStatus, QuestionRequest } from "../../../domain/stream"
import type { ThreadTurn } from "../../../domain/thread"
import type { ThreadResume } from "../sending"
import { activeLive, liveKey } from "../liveness"
import { QuestionCard } from "./QuestionCard"
import { ResumeBoundary } from "./ResumeBoundary"
import { ThreadEmpty } from "./ThreadEmpty"
import { ThreadLoading } from "./ThreadLoading"
import { TurnWindow } from "./TurnWindow"

/**
 * `ThreadBody` — le corps de conversation du fil, extrait de `Thread.tsx` pour le lot L2.
 *
 * L'extraction n'est pas un rangement : `Thread.tsx` mesurait 246 lignes pour un plafond de 250
 * (`packages/webui/AGENTS.md`), et poser la bascule de vue dans un fichier déjà plein l'aurait fait
 * grandir d'un cran de plus. Ce qui reste dans `Thread` est l'**assemblage** : quelles parties monter
 * et dans quel ordre. Ce qui vit ici est le contenu d'un panneau.
 *
 * **Il reste monté en vue `Logs`.** Le fil est masqué, pas démonté : c'est ce qui fait qu'on revient
 * à la conversation sans rechargement ni saut de défilement. `hidden` est donc une propriété, et
 * l'écran qui la décide est l'assembleur.
 */
export function ThreadBody(props: {
  /** Vrai quand le journal remplace le fil à l'écran. Le corps reste monté : rien n'est rejoué. */
  hidden: boolean
  /** Le corps est le conteneur qui défile : `Thread` en garde une référence pour la largeur et le suivi. */
  onRef: (element: HTMLDivElement) => void
  failure?: string
  ready: boolean
  turns: ThreadTurn[]
  now: () => number
  sessionRunning: boolean
  /** L'état de session reçu du flux — l'arbitre unique de la vivacité (ADR-017 §H L7). */
  status: ChatStatus
  body: () => HTMLDivElement | undefined
  questions: QuestionRequest[]
  onAnswer: (id: string, answers: string[][]) => void
  onDismiss: (id: string) => void
  /**
   * La frontière de reprise, avec ses trois gestes (ADR-017 §H L4b). L'écran en est propriétaire : le
   * corps l'affiche après le dernier tour, il ne décide ni de son existence ni de ce que fait un geste.
   */
  resume: ThreadResume
  /**
   * L'identifiant du message assistant **coupé** par une interruption (D-0017). Le corps ne décide rien :
   * il traverse la fenêtre jusqu'à la liste, qui compare cette valeur à l'identifiant de chaque tour.
   */
  interruptedAt?: string
  /** Position capturée par `Thread` **avant** le masquage : elle prime sur toute valeur locale. */
  restore?: () => number | undefined
}) {
  /**
   * Le défilement du fil, gardé ici parce que l'élément est ici.
   *
   * Un conteneur en `display: none` perd sa position : sans cette mémoire, revenir de `Logs` ramènerait
   * en haut du fil — c'est-à-dire nulle part. L'état, lui, n'est jamais rejoué : rien n'est démonté.
   *
   * **Deux phases, et c'est le correctif de QA-2** : un élément masqué répond `scrollTop = 0` et ignore
   * une écriture. Il faut donc lire *avant* le masquage et écrire *après* le retour à l'écran. Un seul
   * `createEffect` lisait après coup (un effet utilisateur passe après la mise à jour du style) : la
   * position retenue valait toujours 0, mesuré le 2026-11-21 (`512 → 0`). D'où deux abonnements au même
   * signal :
   *  - la **capture** est un effet de rendu — il s'exécute avant que le `style` ne soit appliqué ;
   *  - la **restitution** est un effet utilisateur — il s'exécute après, quand l'élément est mesurable.
   */
  let element: HTMLDivElement | undefined
  let savedScroll = 0
  /** Posé au démontage : une écriture différée ne doit pas toucher un élément détaché (F-32). */
  let disposed = false
  /**
   * La poignée de la restitution différée (`R1`) : un `setTimeout` récursif sans poignée survivait au
   * démontage — `disposed` empêchait l'écriture, pas la boucle de reprise.
   */
  let writeTimer: ReturnType<typeof setTimeout> | undefined
  onCleanup(() => {
    disposed = true
    if (writeTimer !== undefined) {
      clearTimeout(writeTimer)
      writeTimer = undefined
    }
  })

  /**
   * La position est retenue **pendant** le défilement, pas seulement au masquage.
   *
   * Sous charge, l'effet de capture pouvait s'exécuter après l'application du `display: none` et lire
   * `0` (QA-2 : `512 → 0` en suite complète, alors que le test isolé passait). Un listener passif
   * garde la dernière position réelle ; la capture au masquage ne l'écrase plus si le corps est déjà
   * caché.
   */
  onMount(() => {
    const track = () => {
      // Le listener n'est **pas** la source de vérité : il ne met à jour la position que sur un corps
      // réellement visible (F-27). Un corps masqué répond `0` et écraserait la capture de `Thread`.
      if (
        element &&
        !props.hidden &&
        element.offsetParent !== null &&
        getComputedStyle(element).display !== "none"
      ) {
        savedScroll = element.scrollTop
      }
    }
    element?.addEventListener("scroll", track, { passive: true })
    onCleanup(() => element?.removeEventListener("scroll", track))
  })

  /**
   * La vivacité est calculée **une fois** pour tout le fil, pas par ligne.
   *
   * C'est la règle même du lot : deux lignes ne peuvent pas décider chacune qu'elles animent. La clé
   * vaut `""` quand la session est au repos — une valeur définie, distincte de l'absence de
   * propriétaire, pour que les lignes sachent qu'elles ne doivent rien animer.
   */
  const liveId = createMemo(() => {
    const live = activeLive(props.turns, props.status)
    return live ? liveKey(live) : ""
  })

  /**
   * Pas de capture de secours ici : `Thread` capture **avant** chaque masquage (liste, carte, crumb,
   * session). Une capture locale masquerait un chemin qui oublie de le faire (F-33).
   */

  /**
   * Restitution : immédiate, puis **après la frame**. Si le premier écrit tombe avant que `display`
   * redevienne visible, il est ignoré ; la frame suivante le réapplique une fois le corps mesurable.
   */
  createEffect(
    on(
      () => props.hidden,
      (hidden, previous) => {
        // Masquer annule la reprise en vol : sur `display: none` elle ne peut pas aboutir, et au retour
        // l'effet la réarme. La laisser tourner écrirait une position périmée (R1).
        if (hidden) {
          if (writeTimer !== undefined) clearTimeout(writeTimer)
          writeTimer = undefined
          return
        }
        if (!previous || !element) return
        // La valeur de `Thread` (capturée avant masquage) prime ; `savedScroll` n'est qu'un repli.
        const top = props.restore?.() ?? savedScroll
        // Une transition qui en remplace une autre annule la précédente : deux boucles écriraient deux
        // positions différentes dans le même corps.
        if (writeTimer !== undefined) {
          clearTimeout(writeTimer)
          writeTimer = undefined
        }
        // Le style peut être appliqué après cet effet : on réessaie jusqu'à ce que le corps soit visible.
        const write = (left: number) => {
          if (disposed || !element) return
          if (element.style.display !== "none") { element.scrollTop = top; return }
          if (left > 0) {
            writeTimer = setTimeout(() => {
              writeTimer = undefined
              write(left - 1)
            }, 0)
          }
        }
        write(5)
      },
    ),
  )

  /**
   * **Ouverture en bas, une seule fois** (D-0020). Le fil arrivait en haut : on ouvrait une session sur
   * son plus vieux message, c'est-à-dire nulle part. Le collage de `TurnWindow` ne suffit pas ici — il
   * suit le travail en cours, il ne décide pas de la position d'arrivée d'une session hydratée.
   *
   * Trois gardes, chacune pour une raison :
   *  - `seeded` : la position posée une fois, un `scrollTop` d'utilisateur n'est jamais réécrit par un
   *    rendu, un delta de stream ou un changement de vue ;
   *  - une hauteur **mesurée** (`scrollHeight > clientHeight`) : au premier `ready`, le contenu des tours
   *    peut ne pas être monté encore ; un corps de hauteur nulle ne prouve aucune position ;
   *  - `props.turns.length` est lue pour que l'effet se réexamine quand l'hydratation arrive.
   */
  let seededScroll = false
  createEffect(() => {
    props.ready
    props.turns.length
    if (seededScroll || !props.ready || !element) return
    const { scrollHeight, clientHeight } = element
    if (scrollHeight - clientHeight <= 0) return
    seededScroll = true
    element.scrollTop = scrollHeight - clientHeight
  })

  return (
    <div
      class="thread-body"
      ref={(node) => {
        element = node
        props.onRef(node)
      }}
      /**
       * `display` en ligne plutôt qu'une classe : le masquage appartient au montage, et la feuille de
       * l'écran (`thread.css`) n'est pas dans le périmètre d'écriture de ce lot. Une règle CSS posée
       * dans `logs.css` viserait la classe d'un autre écran, ce que la convention interdit.
       */
      style={{ display: props.hidden ? "none" : undefined }}
      aria-hidden={props.hidden ? "true" : undefined}
    >
      <Show when={props.failure}>
        <p class="thread-error">{props.failure}</p>
      </Show>

      {/* Le chargement se signale même quand du contenu précédent reste affiché : sinon une session
          froide montrerait les messages de la précédente sans le dire. */}
      <Show when={!props.ready && !props.failure}>
        <ThreadLoading />
      </Show>

      <Show when={props.ready && props.turns.length === 0 && !props.failure}>
        <ThreadEmpty />
      </Show>

      <TurnWindow
        turns={props.turns}
        now={props.now}
        sessionRunning={props.sessionRunning}
        body={props.body}
        reverted={props.resume.reverted()}
        liveId={liveId()}
        interruptedAt={props.interruptedAt}
        hidden={props.hidden}
      />

      {/* La frontière se lit **après le dernier tour**, là où le regard est déjà : ni panneau, ni badge
          au repos. Elle n'existe que si une réponse a été arrêtée ou si un retour arrière est posé. */}
      <Show when={props.resume.boundary()}>
        {(view) => (
          <ResumeBoundary
            messageID={view().messageID}
            reverted={view().reverted}
            busy={props.resume.busy()}
            onContinue={() => void props.resume.resume()}
            onUndo={() => void props.resume.undo()}
            onRestore={() => void props.resume.restore()}
          />
        )}
      </Show>

      <For each={props.questions}>
        {(request) => <QuestionCard request={request} onReply={props.onAnswer} onReject={props.onDismiss} />}
      </For>
    </div>
  )
}
