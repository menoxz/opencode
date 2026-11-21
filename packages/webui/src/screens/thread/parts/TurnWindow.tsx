import { createEffect, createMemo, createSignal, on, onCleanup } from "solid-js"
import type { ThreadTurn } from "../../../domain/thread"
import { nearBottomAt } from "../runtime"
import { FALLBACK_HEIGHT, OVERSCAN, estimateHeight, stickyRange, turnOffsets, turnWindow } from "../window"
import { freshnessContext, type Freshness } from "./Turn"
import { TurnList } from "./TurnList"

/**
 * `freshIds` — les identifiants **jamais vus** : remonté n'est pas neuf (D-0009 M1). Pure et sans DOM,
 * donc elle se démontre seule (`density.test.tsx`).
 */
export function freshIds(seen: Set<string>, ids: readonly string[]): ReadonlySet<string> {
  const fresh = new Set<string>()
  for (const id of ids) {
    if (seen.has(id)) continue
    seen.add(id)
    fresh.add(id)
  }
  return fresh
}

/**
 * `TurnWindow` — monte d'abord les tours qui touchent la zone visible, puis **les garde**.
 *
 * Le fil montait ses 828 tours d'un coup (2026-11-08 : **180 513 nœuds**, rendu à 2,3 Go) ; deux
 * espaceurs remplacent donc les tours non rendus, et le DOM cesse de dépendre de la longueur du fil.
 * Mais un tour sorti de l'écran était aussi **démonté**, donc remonté au retour : le contenu
 * disparaissait en défilant (réfutation du 2026-11-21). L'intervalle rendu est l'**union** des fenêtres
 * vues — il s'élargit avec l'exploration et ne recule jamais ; le premier rendu reste fenêtré.
 *
 * Les hauteurs sont mesurées après la frame, l'estimation de repli figée à la première mesure. Aucune
 * compensation de défilement : `overflow-anchor` ancre le contenu, et l'aller-retour 4000 → 0 de
 * `density.test.tsx` laisse `scrollTop` à 0. Une compensation manuelle créerait le saut qu'elle prétend
 * corriger.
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
}) {
  const [scrollTop, setScrollTop] = createSignal(0)
  const [viewport, setViewport] = createSignal(0)
  /** Version des hauteurs : une mesure qui change doit relancer le calcul de la fenêtre. */
  const [revision, setRevision] = createSignal(0)

  const heights = new Map<string, number>()

  /**
   * Collé au bas du fil, décidé **après** la mesure : au montage `scrollTo(scrollHeight)` s'exécute sur
   * une hauteur estimée et laisse le fil au début de la tranche (mesuré : 134 270 pour 898 836). Le
   * collage se relâche dès que l'utilisateur remonte, sinon on lui arrache sa position à chaque token.
   */
  let sticky = true
  /**
   * Dernière position posée par le programme.
   *
   * Elle existe pour distinguer une **remontée de l'utilisateur** d'une **hausse du contenu** : quand
   * `scrollHeight` grandit, `scrollTop` peut rester en arrière et ressembler à un éloignement du bas.
   * Confondre les deux relâchait le collage au premier token (mesuré : le fil s'ouvrait à 4 444 px du
   * bas et n'y revenait pas). Seule une position franchement **inférieure** à celle qu'on a posée est un
   * geste.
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
          if (body.scrollTop < anchoredAt - 40) sticky = false
          else if (nearBottomAt(body)) sticky = true
        }
        /**
         * L'intention de l'utilisateur, captée **avant** que le défilement n'ait lieu.
         *
         * Blocage signalé le 2026-11-11 : « impossible de scroller avec ma souris comme si le thread
         * était bloqué ». La seule source de relâchement était l'événement `scroll`, or l'effet de
         * collage écrit `scrollTop` dans la même image — il repassait donc avant le relâchement, et
         * chaque tentative de remontée était annulée (mesuré : position posée à `max − 3000`, revenue
         * au fond 900 ms plus tard). `wheel`, `touchmove` et les touches de défilement ne viennent que
         * de l'utilisateur : les écouter donne la priorité au geste sans deviner qui a bougé.
         */
        const release = () => {
          sticky = false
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

  /** L'intervalle **rendu** : l'union des fenêtres vues (D-0010). `window()` reste la fenêtre visible ;
   *  l'intervalle, lui, ne se referme jamais — donc plus de démontage sous le défilement. */
  let kept = { start: Number.POSITIVE_INFINITY, end: -1 }
  const range = createMemo(() => {
    kept = stickyRange(kept, window(), props.turns.length)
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
   * Les identifiants déjà rendus — tours et parts — **pour la vie de cette fenêtre**.
   *
   * L'ensemble vit ici, au-dessus de `TurnList` et de `TraceList`, et pas dans le composant qui rend la
   * ligne : un tour qui remonte remonte aussi toutes ses parts, donc un ensemble local à `TraceList`
   * aurait rendu chaque ligne neuve à chaque remontage — c'est exactement le défaut à corriger.
   *
   * Il est interrogé **une fois par nœud**, à sa création (`Turn` pour le tour, `TraceList` pour ses
   * parts) : la réponse est figée pour la vie du nœud, sinon la classe disparaîtrait au milieu du fondu.
   */
  const seenTurns = new Set<string>()
  const seenParts = new Set<string>()
  const freshness: Freshness = {
    turn: (id) => freshIds(seenTurns, [id]).size > 0,
    part: (key) => freshIds(seenParts, [key]).size > 0,
  }

  // Mesure après la frame : au moment où l'effet tourne, la mise en page du nouveau contenu n'est pas
  // encore faite et `getBoundingClientRect` rendrait la hauteur de la veille.
  createEffect(() => {
    shown()
    const body = props.body()
    if (!body) return
    requestAnimationFrame(() => {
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

  /**
   * Collage au bas, **après** la mise en page.
   *
   * Deux déclencheurs : un contenu qui grandit (le stream) et une mesure qui vient de changer la hauteur
   * réservée par les espaceurs. Dans les deux cas, la hauteur réelle n'existe qu'après la frame — d'où le
   * `requestAnimationFrame`, sur le modèle de `scrollBodyToEnd`.
   *
   * Le collage se relâche de lui-même : si l'utilisateur a remonté, `sticky` est faux et on ne touche
   * plus à sa position. Le relire ici et non le forcer évite de lui arracher le fil pendant une lecture.
   */
  createEffect(() => {
    shown()
    revision()
    const body = props.body()
    if (!body || !sticky) return
    requestAnimationFrame(() => {
      if (!sticky) return
      body.scrollTop = body.scrollHeight
      /**
       * On retient le défilement **réellement atteint**, pas la hauteur du contenu : `scrollHeight` est
       * une hauteur, `scrollTop` un défilement. Les confondre rendait la comparaison de `read()`
       * toujours vraie, donc le collage se relâchait au premier scroll programmé (2026-11-11).
       */
      anchoredAt = body.scrollTop
    })
  })

  return (
    <freshnessContext.Provider value={freshness}>
      <div class="turn-gap" style={{ height: `${gaps().before}px` }} aria-hidden="true" />
      <TurnList turns={shown()} now={props.now} sessionRunning={props.sessionRunning} reverted={props.reverted} liveId={props.liveId} />
      <div class="turn-gap" style={{ height: `${gaps().after}px` }} aria-hidden="true" />
    </freshnessContext.Provider>
  )
}
