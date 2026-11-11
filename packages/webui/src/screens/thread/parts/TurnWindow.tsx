import { createEffect, createMemo, createSignal, on, onCleanup } from "solid-js"
import type { ThreadTurn } from "../../../domain/thread"
import { nearBottomAt } from "../runtime"
import { OVERSCAN, FALLBACK_HEIGHT, estimateHeight, nextSticky, scrollCompensation, turnWindow } from "../window"
import { TurnList } from "./TurnList"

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
}) {
  const [scrollTop, setScrollTop] = createSignal(0)
  const [viewport, setViewport] = createSignal(0)
  /** Version des hauteurs : une mesure qui change doit relancer le calcul de la fenêtre. */
  const [revision, setRevision] = createSignal(0)

  const heights = new Map<string, number>()

  /**
   * La hauteur supposée d'un tour jamais rendu, **figée à la première mesure**.
   *
   * Elle était recalculée à chaque mesure : la moyenne bougeait donc à chaque nouvelle ligne écrite
   * pendant une exécution, ce qui changeait la hauteur réservée au-dessus de la vue, donc le contenu
   * sous les yeux — le fil « remontait » sur des sorties d'outils plus anciennes (2026-11-11). Une
   * estimation un peu fausse ne coûte qu'une barre de défilement approximative ; une estimation qui
   * bouge coûte la position de lecture.
   */
  let frozen: number | undefined
  const fallback = (): number => {
    if (frozen !== undefined) return frozen
    if (heights.size === 0) return FALLBACK_HEIGHT
    frozen = estimateHeight(heights)
    return frozen
  }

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
  /** Dernier défilement observé : distingue un geste de l'utilisateur d'une mesure qui arrive. */
  let lastTop = 0
  /** Dernière hauteur réservée au-dessus de la vue, pour ne compenser que ce qui a réellement changé. */
  let appliedBefore = 0

  createEffect(
    on(
      () => props.body(),
      (body) => {
        if (!body) return
        const read = () => {
          setScrollTop(body.scrollTop)
          setViewport(body.clientHeight)
          lastTop = body.scrollTop
          // Décision **pure** (`window.ts`) : elle comparait une hauteur de contenu à un défilement,
          // donc elle relâchait le suivi au premier scroll programmé (défaut du 2026-11-11).
          sticky = nextSticky(sticky, body.scrollTop, anchoredAt, nearBottomAt(body))
        }
        read()
        body.addEventListener("scroll", read, { passive: true })
        const observer = new ResizeObserver(read)
        observer.observe(body)
        onCleanup(() => {
          body.removeEventListener("scroll", read)
          observer.disconnect()
        })
      },
    ),
  )

  const ids = createMemo(() => props.turns.map((turn) => turn.id))

  const window = createMemo(() => {
    revision()
    // 800 px avant la première mesure : une fenêtre généreuse au montage évite de rendre puis défaire.
    return turnWindow(ids(), heights, scrollTop(), viewport() || 800, OVERSCAN, fallback())
  })

  const shown = createMemo(() => props.turns.slice(window().start, window().end))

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
      // On retient le défilement **réellement atteint**, pas la hauteur du contenu : les deux n'ont pas
      // la même unité, et les confondre relâchait le collage à chaque événement (défaut du 2026-11-11).
      anchoredAt = body.scrollTop
      lastTop = body.scrollTop
    })
  })

  /**
   * Une mesure qui change la hauteur réservée **au-dessus** de la vue décale ce qu'on lit.
   *
   * C'est le geste qui manquait : sans lui, l'arrivée d'une mesure pendant une exécution faisait
   * sauter le fil de plusieurs centaines de pixels — à l'écran, « la session remonte sur des sorties
   * d'outils plus anciennes à chaque nouvelle ligne » (2026-11-11). La compensation ne s'applique que
   * si le défilement n'a pas bougé : quand c'est l'utilisateur qui a défilé, `before` et `scrollTop`
   * ont bougé ensemble et compenser doublerait le mouvement.
   */
  createEffect(() => {
    const next = window().before
    const previous = appliedBefore
    appliedBefore = next
    const body = props.body()
    if (!body || previous === 0) return
    const moved = Math.abs(body.scrollTop - lastTop) >= 1
    const delta = scrollCompensation(previous, next, moved)
    if (delta === 0) return
    requestAnimationFrame(() => {
      body.scrollTop = body.scrollTop + delta
      anchoredAt = body.scrollTop
      lastTop = body.scrollTop
    })
  })

  return (
    <>
      <div class="turn-gap" style={{ height: `${window().before}px` }} aria-hidden="true" />
      <TurnList turns={shown()} now={props.now} sessionRunning={props.sessionRunning} />
      <div class="turn-gap" style={{ height: `${window().after}px` }} aria-hidden="true" />
    </>
  )
}
