import { Match, Show, Switch, createEffect, createMemo, createSignal } from "solid-js"
import type { TurnEntry } from "../../../domain/thread"
import { Icon } from "../../../ui/icons"
import { runningPreview, turnLabel } from "../model"
import { TraceList } from "./TraceList"

/**
 * `TurnTrace` — **une** trajectoire : les appels et les outils d'une section du tour, repliés derrière
 * une ligne de mesure.
 *
 * Ce composant existe parce qu'un tour n'a plus **une** trajectoire mais plusieurs (2026-11-08) : un
 * texte de l'agent clôt la section courante, donc un tour qui écrit, agit, écrit, agit produit quatre
 * sections. Rendre tout dans un seul pli mélangeait les époques — les outils de la fin apparaissaient
 * avant le texte du milieu.
 *
 * Le pli est **paresseux** : un `<details>` fermé garde son contenu dans le DOM, donc la séquence n'est
 * créée qu'à l'ouverture.
 *
 * Il s'ouvre pendant l'exécution et ne se referme qu'à l'**arrêt de la session** — pas à la fin du tour :
 * refermer entre deux appels faisait disparaître la trace sous les yeux pendant que la session
 * travaillait encore. La fermeture retire de la hauteur au-dessus de la réponse, donc on rend au lecteur
 * la hauteur perdue en corrigeant `scrollTop` au même instant.
 *
 * `closedByUser` protège le geste : un bloc fermé à la main ne se rouvre pas au token suivant.
 */
export function TurnTrace(props: {
  entries: readonly TurnEntry[]
  streaming?: boolean
  /**
   * La section est-elle **encore celle sur laquelle la session travaille** ? Distinct de `streaming` :
   * l'arc doit tourner tant que l'agent n'a pas produit de **texte brut**, donc bien après que le dernier
   * outil s'est arrêté (demande du 2026-11-08). `Turn` le calcule par section.
   */
  live?: boolean
  sessionRunning?: boolean
  now?: () => number
}) {
  const streaming = createMemo(() => props.streaming === true)
  /** Ce que l'arc traduit : le travail en cours, pas seulement l'outil en cours. */
  const active = createMemo(() => props.live ?? streaming())

  /**
   * **Une seule ligne : pas d'en-tête** (demande du 2026-11-08).
   *
   * Mesuré sur une session réelle : **784 trajectoires sur ~1 000** ne contiennent qu'une ligne. Un pli
   * « thinks » ou « 1 step » qu'il faut déplier pour voir la seule ligne qu'il contient ne rend aucun
   * service : il ajoute un clic et une ligne d'en-tête pour cacher une ligne de contenu. La ligne
   * s'affiche donc directement, avec son arc et son état (portés par `StepLine` / `ReasoningLine`).
   */
  const single = createMemo(() => props.entries.length <= 1)

  const calls = () => props.entries.filter((entry) => entry.kind === "reasoning").length
  const steps = () => props.entries.filter((entry) => entry.kind === "step").length
  /** Ce qui tourne **maintenant**, sur une ligne, sans déplier. */
  const running = () => runningPreview(props.entries)
  /** Ce que la section a **fait**, une fois terminée. */
  const label = () => turnLabel(props.entries)

  const [open, setOpen] = createSignal(props.streaming === true)
  let frame: HTMLDetailsElement | undefined
  let closedByUser = false

  const close = () => {
    const body = frame?.closest(".thread-body") as HTMLElement | null
    const height = frame?.querySelector(".turn-flow")?.getBoundingClientRect().height ?? 0
    // « Vérifier si le bloc est déplié et le plier » (demande du 2026-11-08) : la seule condition est
    // l'état ouvert. Pas de drapeau « ouvert par moi / par l'utilisateur » — à l'arrêt de l'arc, un
    // bloc encore déplié n'a plus rien à montrer qui bouge, et il pousse la réponse hors de l'écran.
    if (open()) setOpen(false)
    if (body && height > 0) body.scrollTop = Math.max(0, body.scrollTop - height)
  }

  createEffect<boolean>((was) => {
    const now = streaming()
    if (now && !closedByUser) setOpen(true)
    return was || now
  }, false)

  /**
   * L'arrêt de l'arc **plie le bloc** (demande du 2026-11-08).
   *
   * La fermeture suivait l'arrêt de la session : entre la fin de l'arc et l'arrêt complet, le bloc
   * restait déplié sans raison, alors que plus rien ne s'y écrivait. Elle suit maintenant `active()` :
   * dès que la section cesse de travailler, si le bloc est ouvert, il se plie — et la hauteur retirée
   * est rendue au défilement, sinon la réponse saute vers le haut de tout le pli.
   */
  createEffect<boolean>((was) => {
    const busy = active()
    if (was && !busy) close()
    return busy
  }, active())

  /**
   * Le choix **doit être réactif** (correctif du 2026-11-08).
   *
   * Version fautive : un `if (single()) return …` en JS, évalué **une seule fois** à la création du
   * composant. Un tour qui commençait par une seule entrée (un raisonnement) restait donc dans la branche
   * « une ligne » même quand cinq étapes s'y ajoutaient — le bloc n'apparaissait jamais, et ses lignes
   * s'affichaient nues au milieu du fil. Un `Switch` réévalue à chaque changement et bascule dans le bon
   * rendu.
   */
  return (
    <Switch>
      <Match when={single()}>
        <div class="turn-flow is-single">
          <TraceList entries={props.entries} now={props.now} />
        </div>
      </Match>
      <Match when={!single()}>
        <details
      class="turn-trace"
      ref={frame}
      open={open()}
      onToggle={(event) => {
        const opened = event.currentTarget.open
        setOpen(opened)
        closedByUser = !opened
      }}
    >
      <summary class="turn-trace-head">
        <Icon name="list" size={16} />
        {/* Tant que la section tourne, l'en-tête dit qu'elle travaille : un arc qui tourne. Sans lui, un
            tour qui n'a produit que du raisonnement affichait une ligne presque vide. */}
        <Show when={active()}>
          <span class="ui-spinner turn-trace-live" aria-hidden="true" />
        </Show>
        {/* L'outil en cours parle ; sans outil en cours, c'est le nom qui parle — jamais de ligne muette. */}
        <Show when={running() ? undefined : label()}>
          {(name) => <span class="turn-trace-name">{name()}</span>}
        </Show>
        <Show when={running()}>
          <span class="turn-trace-running">{running()}</span>
        </Show>
        <span class="turn-trace-count">
          <Show when={calls() > 0}>{calls()} {calls() === 1 ? "call" : "calls"}</Show>
          <Show when={calls() > 0 && steps() > 0}> · </Show>
          <Show when={steps() > 0}>{steps()} {steps() === 1 ? "step" : "steps"}</Show>
        </span>
      </summary>
      <Show when={open()}>
        <div class="turn-flow">
          <TraceList entries={props.entries} now={props.now} />
        </div>
      </Show>
    </details>
      </Match>
    </Switch>
  )
}
