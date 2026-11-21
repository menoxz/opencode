import { createEffect, createMemo, createSignal, on, onCleanup } from "solid-js"
import type { ThreadTurn } from "../../../domain/thread"
import { nearBottomAt } from "../runtime"
import { FALLBACK_HEIGHT, OVERSCAN, estimateHeight, turnWindow } from "../window"
import { freshnessContext, type Freshness } from "./Turn"
import { TurnList } from "./TurnList"

/**
 * `freshIds` — les identifiants **jamais vus**, et ils le restent.
 *
 * La fenêtre démonte les tours hors écran et les remonte au retour ; une animation posée sur la classe
 * du tour rejouait donc à chaque aller-retour, et le fil semblait disparaître puis réapparaître pendant
 * le défilement (D-0009, M1). La seule question qui vaille est « cet identifiant a-t-il déjà été
 * rendu ? » : elle s'écrit ici, pure et sans DOM, donc elle se démontre seule (`density.test.tsx`).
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
 * `TurnWindow` — ne monte que les tours qui touchent la zone visible.
 *
 * Le fil montait ses 828 tours d'un coup : **180 513 nœuds**, un processus de rendu à 2,3 Go, pour un tas
 * JavaScript de 494 Mo qui ne grossissait pas (mesure du 2026-11-08). Le problème n'était donc pas les
 * données mais le DOM. Ici, deux espaceurs remplacent les tours non rendus : la barre de défilement garde
 * sa longueur, la position reste juste, et le nombre de nœuds devient indépendant de la longueur du fil.
 *
 * **Les hauteurs sont mesurées, jamais supposées durablement** : chaque tour rendu est mesuré après la
 * frame, et sa hauteur réelle remplace l'estimation. C'est ce qui empêche la barre de défilement de
 * mentir sur un fil mêlant messages courts et appels d'outils.
 *
 * **Aucune compensation manuelle du défilement**, volontairement : la fenêtre glisse *parce qu'on a
 * défilé*, donc ajouter la variation de l'espaceur au `scrollTop` doublerait le mouvement. Le navigateur
 * ancre déjà le contenu au-dessus du viewport (`overflow-anchor`, actif par défaut), ce qui suffit pour
 * les corrections de mesure. Une compensation écrite à la main corrigerait un saut et en créerait un autre.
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
   * Collé au bas du fil.
   *
   * La fenêtre rend une tranche : au montage, la hauteur réelle du contenu n'existe pas encore, donc le
   * `scrollTo(scrollHeight)` de `Thread` s'exécute sur une hauteur estimée et laisse le fil au début de
   * ce qu'il a rendu (mesuré : `scrollTop` 134 270 pour 898 836, jamais en bas). Le collage est donc
   * décidé ici, après la mesure, et **relâché dès que l'utilisateur remonte** — sinon on lui arracherait
   * la position à chaque token.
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
        const releaseOnKey = (event: KeyboardEvent) => {
          if (event.key === "ArrowUp" || event.key === "PageUp" || event.key === "Home") release()
        }
        read()
        body.addEventListener("scroll", read, { passive: true })
        body.addEventListener("wheel", release, { passive: true })
        body.addEventListener("touchmove", release, { passive: true })
        body.addEventListener("keydown", releaseOnKey)
        const observer = new ResizeObserver(read)
        observer.observe(body)
        onCleanup(() => {
          body.removeEventListener("scroll", read)
          body.removeEventListener("wheel", release)
          body.removeEventListener("touchmove", release)
          body.removeEventListener("keydown", releaseOnKey)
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

  const shown = createMemo(() => props.turns.slice(window().start, window().end))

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
      <div class="turn-gap" style={{ height: `${window().before}px` }} aria-hidden="true" />
      <TurnList turns={shown()} now={props.now} sessionRunning={props.sessionRunning} reverted={props.reverted} liveId={props.liveId} />
      <div class="turn-gap" style={{ height: `${window().after}px` }} aria-hidden="true" />
    </freshnessContext.Provider>
  )
}
