import { For, Match, Show, Switch, createEffect, createSignal } from "solid-js"
import type { ThreadTurn, TurnEntry } from "../../../domain/thread"
import { Icon } from "../../../ui/icons"
import { runningPreview, turnLabel } from "../model"
import { ReasoningLine } from "./ReasoningLine"
import { StepLine } from "./StepLine"
import { TurnText } from "./TurnText"
import { TurnUser } from "./TurnUser"

/**
 * `Turn` — un message du fil : sa **réponse**, et sous elle sa **trajectoire** repliée.
 *
 * **La décision du 2026-11-08, et pourquoi elle n'est pas « replier le message ».** Avec un
 * raisonnement par appel, une session réelle monte 468 messages pour 3 117 raisonnements, 4 029 étapes
 * et 1 096 textes — environ 8 200 lignes. Replier le message entier aurait marché pour la densité et
 * échoué sur l'essentiel : on lit un fil pour sa **réponse**, et cacher le texte derrière un clic
 * transforme la lecture en exploration.
 *
 * D'où la séparation : le texte reste **dehors**, et seule la trajectoire — raisonnements et étapes
 * d'outils — se replie derrière une ligne de mesure (« 6 calls · 12 steps »). Un tour au repos tient
 * donc en une ligne de trace plus sa réponse.
 *
 * **Ce qui reste ouvert.** Un tour en cours (`streaming`) ouvre sa trajectoire : replier ce qui est en
 * train de se passer donnerait l'impression que rien ne se passe, ce qui est le seul état où le fil
 * doit parler.
 *
 * **L'ordre.** Les entrées sont rendues dans l'ordre du serveur. Les textes sont posés après la trace :
 * sur les séquences mesurées (`RSRSSRSRSSRT`), la réponse vient en dernier, et la sortir du pli ne
 * change donc pas l'ordre réel. Un message qui entrelacerait texte et outils verrait ses textes
 * regroupés à la fin — c'est le compromis assumé de cette vue.
 */
export function Turn(props: { turn: ThreadTurn; now?: () => number }) {
  // Un tour utilisateur a sa propre identite : trace d'une demande deja envoyee, en lecture, sans
  // sequence. Il delegue au lieu de multiplier les `Show` negatifs ici.
  if (props.turn.role === "user") return <TurnUser text={props.turn.text} at={props.turn.at} />

  const trace = () => props.turn.entries.filter((entry) => entry.kind !== "text")
  const texts = () => props.turn.entries.flatMap((entry) => (entry.kind === "text" ? [entry.text] : []))
  const calls = () => trace().filter((entry) => entry.kind === "reasoning").length
  const steps = () => trace().filter((entry) => entry.kind === "step").length

  /**
   * Ce qui tourne **maintenant**, sur une ligne, sans déplier (demande du 2026-11-08).
   *
   * La valeur : un tour de huit appels dure des minutes ; l'en-tête disait « 8 calls · 14 steps » —
   * un total, jamais l'état. Refermé, le pli ne disait plus rien de ce qui se passait, alors que la
   * trace est justement ouverte pendant l'exécution. La ligne vient de `runningPreview`, donc d'un
   * calcul pur : elle se met à jour à chaque étape, et **disparaît** dès qu'aucun outil ne tourne,
   * parce qu'un en-tête qui parle encore quand rien n'arrive est du bruit (ADR-013 §1).
   */
  const running = () => runningPreview(props.turn.entries)

  /** Ce que le tour a **fait**, pour un tour terminé — voir `turnLabel` et sa mesure (44 libellés
   *  distincts pour 487 tours avant ce changement). */
  const label = () => turnLabel(props.turn.entries)

  /**
   * Le pli est **paresseux** : un `<details>` fermé garde son contenu dans le DOM. Sans ce signal,
   * replier visuellement 8 200 lignes n'en retirait aucune, et le gain d'allègement aurait été nul
   * (c'est le défaut déjà rencontré sur la ligne de raisonnement). Ici la séquence n'est créée qu'une
   * fois ouverte.
   *
   * Il s'ouvre pendant l'exécution et se **referme en fin de tour** (demande du 2026-11-08). Avant,
   * un tour qui avait streamé restait ouvert pour toujours : mesuré, 2 trajectoires encore ouvertes sur
   * 496, dont une de 966 px hors écran. Le repli ne se produit que **sur la transition**
   * en-cours → fini : un tour déjà terminé au chargement reste comme il est, sinon l'historique se
   * replierait sous les yeux à chaque re-rendu.
   *
   * La fermeture retire de la hauteur **au-dessus** de la réponse : sans compensation, le texte lu
   * saute vers le haut de toute la hauteur du pli (966 px mesurés). On rend donc au lecteur la
   * hauteur perdue en corrigeant `scrollTop` du corps au même instant.
   */
  const [open, setOpen] = createSignal(props.turn.streaming)
  let frame: HTMLDetailsElement | undefined
  createEffect<boolean>((was) => {
    const now = props.turn.streaming
    if (now) {
      setOpen(true)
      return now
    }
    if (was) {
      const body = frame?.closest(".thread-body") as HTMLElement | null
      const height = frame?.querySelector(".turn-flow")?.getBoundingClientRect().height ?? 0
      setOpen(false)
      if (body && height > 0) body.scrollTop = Math.max(0, body.scrollTop - height)
    }
    return now
  }, props.turn.streaming)

  return (
    <article class="turn" classList={{ "is-live": props.turn.streaming }}>
      <Show when={props.turn.streaming}>
        <header class="turn-head">
          <span class="turn-live" aria-hidden="true" />
        </header>
      </Show>

      <Show when={trace().length > 0}>
        <details
          class="turn-trace"
          ref={frame}
          open={open()}
          onToggle={(event) => setOpen(event.currentTarget.open)}
        >
          <summary class="turn-trace-head">
            {/* `list` et non `plus` (demande du 2026-11-08) : un « + » annonce « il y a autre chose »,
                sans dire quoi. La trajectoire est une **suite** d'appels et d'outils — le pictogramme
                de liste le dit, et le nom à côté le confirme. */}
            <Icon name="list" size={16} />
            {/* Le nom d'un tour **terminé** : ce qu'il a fait, dérivé de ses étapes (`turnLabel`).
                Pendant l'exécution, c'est l'outil en cours qui parle — un résumé de ce qui n'est pas
                fini serait un mensonge sur l'état, et changerait à chaque appel. */}
            <Show when={props.turn.streaming ? undefined : label()}>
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
              <For each={trace()}>{(entry) => <TraceEntry entry={entry} now={props.now} />}</For>
            </div>
          </Show>
        </details>
      </Show>

      <For each={texts()}>{(text) => <TurnText text={text} role="assistant" />}</For>
    </article>
  )
}

/**
 * Une entrée de la trajectoire. Le `Switch` sur `Match` **rétrécit** le type : c'est la seule façon
 * d'accéder à `entry.step` sans test de type répété à chaque usage.
 */
function TraceEntry(props: { entry: TurnEntry; now?: () => number }) {
  return (
    <Switch>
      <Match when={props.entry.kind === "step" ? props.entry : undefined}>
        {(entry) => <StepLine step={entry().step} now={props.now} />}
      </Match>
      <Match when={props.entry.kind === "reasoning" ? props.entry : undefined}>
        {(entry) => <ReasoningLine block={entry().block} />}
      </Match>
    </Switch>
  )
}
