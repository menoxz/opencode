import { createEffect, createMemo, createSignal, on, onCleanup } from "solid-js"
import type { ThreadTurn } from "../../../domain/thread"
import { nearBottomAt } from "../runtime"
import { FALLBACK_HEIGHT, OVERSCAN, estimateHeight, freshIds, stickyRange, tailRange, turnOffsets, turnWindow } from "../window"
import { freshnessContext, type Freshness } from "./Turn"
import { TurnList } from "./TurnList"

/**
 * `TurnWindow` — monte les tours qui touchent la zone visible, puis **les garde**.
 *
 * Le fil montait ses 828 tours d'un coup (2026-11-08 : **180 513 nœuds**, 2,3 Go) ; deux espaceurs
 * remplacent les tours non rendus. Un tour sorti de l'écran était aussi démonté, donc remonté au
 * retour (réfutation du 2026-11-21) : l'intervalle rendu est l'**union** des fenêtres vues, il ne
 * recule jamais. Hauteurs mesurées après la frame, estimation de repli figée, aucune compensation de
 * défilement (`overflow-anchor` ancre le contenu).
 */
export function TurnWindow(props: {
  turns: readonly ThreadTurn[]
  now?: () => number
  sessionRunning?: boolean
  /** Le conteneur défilant : c'est lui qui donne le défilement et la hauteur visible. */
  body: () => HTMLElement | undefined
  /** Les tours derrière la frontière d'un retour arrière — transmis tel quel à la liste. */
  reverted?: ReadonlySet<string>
  /** La clé du seul indicateur vivant de la session — voir `StepLine.liveId`, même contrat. */
  liveId?: string
  interruptedAt?: string
  /** Le corps est masqué (vue enfant active ou `Logs`) : le collage au bas doit s'abstenir. */
  hidden?: boolean
}) {
  /** La position **réelle** du corps dès sa construction (D-0011) : à `0`, la fenêtre partait du haut, la
   *  lecture du fond en faisait l'union `0 .. fond`, et le tour envoyé tombait hors de `window().end`. */
  const start = props.body()
  const [scrollTop, setScrollTop] = createSignal(start?.scrollTop ?? 0)
  const [viewport, setViewport] = createSignal(start?.clientHeight ?? 0)
  /** Version des hauteurs : une mesure qui change doit relancer le calcul de la fenêtre. */
  const [revision, setRevision] = createSignal(0)

  const heights = new Map<string, number>()

  /** Collé au bas, décidé **après** la mesure (au montage `scrollTo(scrollHeight)` s'exécute sur une
   *  hauteur estimée : mesuré 134 270 pour 898 836). Un **signal** (D-0011), car collé il fixe la fin de
   *  l'intervalle rendu ; sa valeur initiale suit la position connue, jamais « en bas » supposé. */
  const [sticky, setSticky] = createSignal(start === undefined || nearBottomAt(start))
  /** L'intervalle **rendu** : l'union des fenêtres vues (D-0010). `window()` reste la fenêtre visible ;
   *  l'intervalle, lui, ne se referme jamais — donc plus de démontage sous le défilement. */
  let kept = { start: Number.POSITIVE_INFINITY, end: -1 }
  /** L'origine de l'intervalle n'est pas la construction mais le premier **atterrissage au fond** : un
   *  corps sans contenu mesuré se lit comme « au fond » (`0 − 0 − 0`), et l'intervalle retenu d'ici là
   *  contient le début du fil (mesuré au reload long : `16/16` rendus). Une seule réinitialisation. */
  let ready = false
  /**
   * Dernière position posée par le programme : elle distingue une **remontée de l'utilisateur** d'une
   * **hausse du contenu** (`scrollHeight` grandit, `scrollTop` reste en arrière). Les confondre relâchait
   * le collage au premier token (mesuré : fil ouvert à 4 444 px du bas, sans retour). Seule une position
   * franchement **inférieure** à celle qu'on a posée est un geste.
   */
  let anchoredAt = 0

  createEffect(
    on(
      () => props.body(),
      (body) => {
        if (!body) return
        const read = () => {
          setScrollTop(body.scrollTop)
          setViewport(body.clientHeight)
          if (body.scrollTop < anchoredAt - 40) setSticky(false)
          // Sinon c'est la position qui décide — pas un état supposé : un fil ouvert en haut n'est pas
          // « au fond », et depuis D-0011 c'est le collage qui fixe la fin de l'intervalle rendu.
          else setSticky(nearBottomAt(body))
          /** Le premier atterrissage au fond refait l'origine, **une seule fois**. Un corps plus court que
           *  sa fenêtre ne défile pas : il ne prouve aucune position, il ne fixe donc rien. */
          if (ready) return
          if (body.scrollHeight - body.clientHeight <= 1 || !nearBottomAt(body)) return
          ready = true
          kept = { start: Number.POSITIVE_INFINITY, end: -1 }
          setRevision((value) => value + 1)
        }
        /**
         * Le geste, capté **avant** le défilement : « impossible de scroller avec ma souris »
         * (2026-11-11). Le collage écrit `scrollTop` dans la même image, donc `scroll` repassait avant le
         * relâchement. `wheel`, `touchmove` et les touches ne viennent que de l'utilisateur.
         */
        const release = () => {
          setSticky(false)
        }
        /** `is-fresh` n'est qu'un **état d'animation** : depuis D-0010 le nœud ne meurt plus, la classe
         *  serait donc posée pour toujours. Retirée à la fin du fondu, sur l'élément qui la porte. */
        const settle = (event: Event) => {
          const target = event.target
          if (target instanceof Element) target.classList.remove("is-fresh")
        }
        const releaseOnKey = (event: KeyboardEvent) => {
          if (event.key === "ArrowUp" || event.key === "PageUp" || event.key === "Home") release()
        }
        read()
        body.addEventListener("scroll", read, { passive: true })
        body.addEventListener("wheel", release, { passive: true })
        body.addEventListener("touchmove", release, { passive: true })
        body.addEventListener("keydown", releaseOnKey)
        body.addEventListener("animationend", settle)
        const observer = new ResizeObserver(read)
        observer.observe(body)
        onCleanup(() => {
          body.removeEventListener("scroll", read)
          body.removeEventListener("wheel", release)
          body.removeEventListener("touchmove", release)
          body.removeEventListener("keydown", releaseOnKey)
          body.removeEventListener("animationend", settle)
          observer.disconnect()
        })
      },
    ),
  )

  const ids = createMemo(() => props.turns.map((turn) => turn.id))

  /**
   * L'estimation de hauteur d'un tour non rendu, **figée à la première mesure**.
   *
   * Recalculée à chaque mesure, la moyenne mobile changeait la hauteur de tous les tours jamais rendus,
   * donc l'espaceur au-dessus de la vue : le contenu se décalait pendant que `scrollTop` ne bougeait
   * pas — « le fil remonte sur des sorties d'outils plus anciennes à chaque nouvelle ligne ».
   */
  let frozenFallback: number | undefined
  const fallbackHeight = () => {
    if (frozenFallback !== undefined) return frozenFallback
    if (heights.size === 0) return FALLBACK_HEIGHT
    frozenFallback = estimateHeight(heights)
    return frozenFallback
  }

  const window = createMemo(() => {
    revision()
    // 800 px avant la première mesure : une fenêtre généreuse au montage évite de rendre puis défaire.
    return turnWindow(ids(), heights, scrollTop(), viewport() || 800, OVERSCAN, fallbackHeight())
  })

  /** L'intervalle rendu : la fenêtre vue, **queue comprise** quand on est collé au bas (D-0011), et
   *  l'union simple tant que la position de départ n'est pas établie. */
  const range = createMemo(() => {
    const next = window()
    kept = ready
      ? tailRange(kept, next, props.turns.length, sticky())
      : stickyRange(kept, next, props.turns.length)
    return kept
  })

  /**
   * Les espaceurs, calculés sur l'intervalle rendu et non sur la fenêtre.
   *
   * Un espaceur au milieu de l'intervalle créerait un trou visible entre deux tours rendus : ils sont
   * donc uniquement avant `start` et après `end`, et leur somme avec les hauteurs rendues vaut `total`.
   */
  const gaps = createMemo(() => {
    revision()
    const offsets = turnOffsets(ids(), heights, fallbackHeight())
    const { start, end } = range()
    return {
      before: offsets.tops[start] ?? offsets.total,
      after: end < offsets.tops.length ? Math.max(0, offsets.total - offsets.tops[end]) : 0,
    }
  })

  const shown = createMemo(() => props.turns.slice(range().start, range().end))

  /**
   * Les identifiants déjà rendus — tours et parts — **pour la vie de cette fenêtre**. L'ensemble vit
   * au-dessus de `TurnList` : un tour qui remonte remonte ses parts, donc un ensemble local aurait rendu
   * chaque ligne neuve. Interrogé **une fois par nœud**, réponse figée (sinon la classe s'efface en fondu).
   */
  const seenTurns = new Set<string>()
  const seenParts = new Set<string>()
  const freshness: Freshness = {
    turn: (id) => freshIds(seenTurns, [id]).size > 0,
    part: (key) => freshIds(seenParts, [key]).size > 0,
  }

  // Mesure après la frame : `getBoundingClientRect` rend la hauteur de la veille (prompts `data-turn-id`, D-0011).
  /** Poignée de la frame de mesure (`R1`) : une frame planifiée avant le masquage ou le démontage
   *  lisait un corps invisible, donc des hauteurs nulles. */
  let measureFrame: number | undefined
  createEffect(() => {
    shown()
    const body = props.body()
    // Un corps masqué ne se mesure pas : il rend des hauteurs nulles, donc une estimation fausse.
    if (props.hidden || !body) return
    if (measureFrame !== undefined) cancelAnimationFrame(measureFrame)
    measureFrame = requestAnimationFrame(() => {
      measureFrame = undefined
      let changed = false
      for (const node of body.querySelectorAll<HTMLElement>("[data-turn-id]")) {
        const id = node.dataset.turnId
        if (!id) continue
        const height = node.getBoundingClientRect().height
        if (height <= 0) continue
        const known = heights.get(id)
        if (known === undefined || Math.abs(known - height) > 1) {
          heights.set(id, height)
          changed = true
        }
      }
      if (changed) setRevision((value) => value + 1)
    })
  })

  /** Collage au bas **après** la frame ; il se relâche quand `sticky` est faux. */
  let snapFrame: number | undefined
  /** Les frames en vol : ni le masquage ni le démontage ne doivent en laisser une (QA-2, `R1`). */
  const cancelFrames = () => {
    if (snapFrame !== undefined) cancelAnimationFrame(snapFrame)
    if (measureFrame !== undefined) cancelAnimationFrame(measureFrame)
    snapFrame = undefined
    measureFrame = undefined
  }
  onCleanup(cancelFrames)
  createEffect(on(() => props.hidden, (hidden) => { if (hidden) cancelFrames() }))

  createEffect(() => {
    shown()
    revision()
    const body = props.body()
    // Un corps masqué ne se colle pas au bas : il perdrait la position que `ThreadBody` doit rendre.
    if (props.hidden || !body || !sticky()) return
    // Sans débordement, un collage écrirait `0` et écraserait la position restaurée (QA-2).
    if (body.scrollHeight <= body.clientHeight) return
    snapFrame = requestAnimationFrame(() => {
      snapFrame = undefined
      if (props.hidden || !sticky()) return
      body.scrollTop = body.scrollHeight
      /**
       * On retient le défilement **réellement atteint**, pas la hauteur du contenu : `scrollHeight` est
       * une hauteur, `scrollTop` un défilement. Les confondre rendait la comparaison de `read()` toujours
       * vraie, donc le collage se relâchait au premier scroll programmé (2026-11-11).
       */
      anchoredAt = body.scrollTop
    })
  })

  return (
    <freshnessContext.Provider value={freshness}>
      <div class="turn-gap" style={{ height: `${gaps().before}px` }} aria-hidden="true" />
      <TurnList turns={shown()} now={props.now} sessionRunning={props.sessionRunning} reverted={props.reverted} liveId={props.liveId} interruptedAt={props.interruptedAt} />
      <div class="turn-gap" style={{ height: `${gaps().after}px` }} aria-hidden="true" />
    </freshnessContext.Provider>
  )
}
