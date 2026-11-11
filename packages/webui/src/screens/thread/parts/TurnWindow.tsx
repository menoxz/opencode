import { createEffect, createMemo, createSignal, on, onCleanup } from "solid-js"
import type { ThreadTurn } from "../../../domain/thread"
import { nearBottomAt } from "../runtime"
import { OVERSCAN, turnWindow } from "../window"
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
    return turnWindow(ids(), heights, scrollTop(), viewport() || 800, OVERSCAN)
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
      anchoredAt = body.scrollHeight
      body.scrollTop = body.scrollHeight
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
