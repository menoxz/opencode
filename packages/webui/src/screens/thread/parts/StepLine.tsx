import { Show, createSignal } from "solid-js"
import type { StepView } from "../../../domain/thread"
import { formatDuration } from "../../../domain/thread"
import { GlyphSpinner } from "../../../ui/glyph-spinner"
import { Icon } from "../../../ui/icons"
import { Tooltip } from "../../../ui/Tooltip"
import { auditId, auditLabel } from "../audit-id"
import { stepDuration } from "../liveness"
import { streamCopy } from "../model"
import { stepDiff } from "../step-diff"
import {
  stepFailure,
  stepMetric,
  stepObject,
  stepOutput,
  toolFamily,
  toolVerb,
} from "../step-identity"

/**
 * `StepLine` — une étape d'exécution du harnais : ce qui a été demandé, ce qui a été rendu, et l'état.
 *
 * La ligne applique `docs/web-ui/IDENTITE-SORTIES-OUTILS.md`. Trois niveaux, et c'est ce qui distingue
 * un domaine d'un autre :
 *  - **primaire, au repos** : `[icône de famille] [verbe] [objet] [métrique du domaine] [état] [durée]`.
 *    La métrique vient des compteurs réels du serveur (`stepMetric`) — `100 files` pour un `glob`,
 *    `created` pour un `write`, `4 actions · 2 failed` pour un lot. Un domaine sans compteur vérifiable
 *    n'en reçoit pas : `read` n'affiche rien, parce que le serveur ne dit pas combien il a chargé ;
 *  - **secondaire, au dépliage** : l'entrée (avec le nom technique de l'outil, pour le diagnostic) puis
 *    la sortie, chacune dans son bloc ;
 *  - **échec, toujours visible** : la première ligne du message, en ligne, sans déplier — c'est la
 *    donnée qu'on recopie dans une recherche (règle 4 des fiches). Une sortie vide se dit
 *    (« runs nothing ») plutôt que de laisser une ligne muette (règle 5).
 *
 * L'état est porté par le **mot** (`queued`, `running`, `done`, `failed`), jamais par une couleur :
 * l'accent chromatique est réservé à l'erreur (ADR-013 §1). Le détail reste replié au repos — la sortie
 * d'un `bash` fait quarante lignes, elle est derrière un clic, et la ligne tient une hauteur de rangée.
 *
 * **Identifiants d'audit** (`AC-10`a, ADR-017 §H L1). La ligne est rattachable à son message, à sa
 * partie et à son appel : `data-message`, `data-part`, `data-call` sur l'élément de ligne, et le même
 * contenu dans une infobulle. Rien de tout cela ne s'affiche : le texte de la ligne reste le verbe,
 * l'objet et l'état — une ligne auditable ne coûte pas un caractère de plus à lire.
 */
export function StepLine(props: {
  step: StepView
  now?: () => number
  /**
   * Le **signal de vivacité** de la session (`liveness.ts`), pas un élu.
   *
   * Trois valeurs, trois sens :
   *  - une clé non vide (`step:…`, `reasoning:…`) : la session travaille, donc chaque pas en cours porte
   *    son propre indicateur — deux outils peuvent tourner en même temps (`D-0009`, M3) ;
   *  - `""` : la session est au repos, rien n'anime, y compris une partie restée `running` côté serveur ;
   *  - `undefined` : la ligne n'appartient à aucune session — montage isolé (test, aperçu). Elle suit
   *    alors son seul état, puisqu'il n'y a pas de session pour la démentir.
   */
  liveId?: string
  /**
   * La session a été interrompue **sur ce tour** (D-0017). Une étape qui se dit encore en cours n'anime
   * plus et ne compte plus : elle affiche `Stopped`, avec la durée qu'elle avait au moment de la coupe.
   * Une étape déjà terminée n'est pas concernée — son état réel reste le sien.
   */
  interrupted?: boolean
  /**
   * La ligne apparaît pour la **première** fois dans le fil — voir `Turn.freshnessContext`.
   *
   * Constant pour la vie du nœud : c'est ce qui fait que le fondu d'arrivée ne rejoue pas quand la
   * fenêtre remonte un tour déjà vu (`D-0009`, M1).
   */
  fresh?: boolean
}) {
  const copy = streamCopy()
  const output = () => stepOutput(props.step)
  const failure = () => stepFailure(props.step)
  const metric = () => stepMetric(props.step)
  const diff = () => stepDiff(props.step)
  /** Les identifiants stables, ou rien : une partie non rattachable n'invente pas d'attribut. */
  const audit = () => auditId(props.step)
  /**
   * Le détail n'existe dans le DOM **qu'ouvert** (ADR-017 §H L6, `AC-12`). Le `<details>` reste le
   * contrôle — c'est lui qui porte le clavier, le focus et le pli natif — mais son contenu n'est monté
   * qu'à la demande : une sortie de `bash` fait quarante lignes que personne ne relit, et 3 000 pas
   * payaient ce DOM au repos pour une ligne de 32 px.
   *
   * L'état est **local et jamais réécrit** : ni l'arrivée de la sortie ni le passage `running →
   * executed` ne referment un détail que l'utilisateur a ouvert. Un `createEffect` qui replierait sur
   * changement d'état ferait exactement ce que `AC-12` interdit — le processus se replierait à
   * l'arrivée du résultat.
   */
  const [open, setOpen] = createSignal(false)
  /**
   * La durée d'une étape **en cours** s'actualise à l'horloge (demande du 2026-11-08) : une étape qui
   * dure sans émettre d'événement affichait un temps figé, et rien ne montrait qu'elle travaillait
   * encore. L'heure vient du parent (`now`) au lieu d'être lue ici : c'est ce qui évite de re-projeter
   * tout le fil une fois par seconde pour un seul compteur.
   */
  const duration = () =>
    interruptedNow() ? stepDuration(props.step) : stepDuration(props.step, props.now?.())

  /**
   * La raison pour laquelle un pas **terminalisé** ne prouve rien.
   *
   * `stepFailure` ne parle que d'un pas `failed` : sur un pas `executed` coupé, la raison peut venir de
   * la sortie elle-même (`exit unknown`). Les deux sont lues, parce que la coupure ne choisit pas
   * toujours la même des deux formes pour revenir.
   */
  const unknownResult = () =>
    `${failure() ?? ""}\n${output()?.text ?? ""}`.toLowerCase().includes("unknown")

  /**
   * Une interruption a coupé le fil : le pas cesse d'être « en cours » sans devenir « fini ».
   *
   * D-0018 : le serveur **terminalise** ce qui était en cours au moment de l'arrêt, et le `bash` coupé
   * revient `executed`, sans sortie ou avec `exit unknown`. Se fier au seul état laissait donc la
   * dernière ligne du tour s'afficher `done` — un résultat qui n'a jamais eu lieu. Un pas `executed`
   * qui a une vraie sortie n'est pas concerné : son état réel reste le sien.
   */
  const interruptedNow = () =>
    props.interrupted === true &&
    (props.step.state === "running" ||
      props.step.state === "pending" ||
      (props.step.state === "executed" &&
        (output() === undefined || output()?.empty === true || unknownResult())))

  /**
   * La ligne anime-t-elle ? Oui dès qu'elle **travaille**.
   *
   * `D-0009` M3 a retiré l'arbitrage par `activeLive` : deux outils qui tournent en même temps sont deux
   * travaux différents, et une seule animation pour les deux faisait passer le second pour immobile.
   * `D-0015` retire le second verrou, celui de la vivacité de la session (`liveId`) : une étape restée
   * `running` alors que la session est `idle` garde son spinner. L'état du pas est la donnée ; la
   * vivacité de la session ne l'efface pas — sinon l'écran montre un travail en cours sans animation et
   * se contredit. `activeLive` garde son rôle pour l'en-tête, pas pour arbitrer ici.
   */
  const spinner = () => !interruptedNow() && (props.step.state === "running" || props.step.state === "pending")

  const line = () => (
    <details
      class="step"
      classList={{ [`is-${props.step.state}`]: true, "is-interrupted": interruptedNow(), "is-fresh": props.fresh === true }}
      data-message={audit()?.messageID}
      data-part={audit()?.partID}
      data-call={audit()?.callID}
      open={open()}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary class="step-head">
        {/* L'outil tourne : un arc qui tourne **au début de la ligne** (demande du 2026-11-08). Le mot
            d'état `running` était seul, en fin de ligne, et se lisait comme du texte. L'animation
            réutilise `ui-spinner` (900 ms, coupée sous `prefers-reduced-motion`) : rien de nouveau à
            maintenir, et elle disparaît avec l'état puisqu'elle n'est montée que pendant celui-ci. */}
        <Show when={spinner()}>
          <GlyphSpinner class="step-live" />
        </Show>
        <Icon name={toolFamily(props.step.tool)} size={16} />
        <span class="step-verb">{toolVerb(props.step.tool)}</span>
        <Show when={stepObject(props.step)}>
          <span class="step-title">{stepObject(props.step)}</span>
        </Show>
        <Show when={metric()}>
          <span class="step-metric">{metric()}</span>
        </Show>
        {/* L'ampleur de l'écriture, en fin de ligne (demande du 2026-11-08) : `+30` vert, `−6` rouge.
            Un seul des deux s'affiche quand l'autre vaut zéro — `−0` n'est pas une information. */}
        <Show when={diff()}>
          {(value) => (
            <span class="step-diff">
              <Show when={value().added > 0}>
                <span class="step-diff-add">+{value().added}</span>
              </Show>
              <Show when={value().removed > 0}>
                <span class="step-diff-del">−{value().removed}</span>
              </Show>
            </span>
          )}
        </Show>
        <Show when={failure()}>
          <span class="step-failure">{failure()}</span>
        </Show>
        <span class="step-state">{interruptedNow() ? copy.stopped : copy.stepState[props.step.state]}</span>
        {/* Une durée ne s'affiche que si elle existe (ADR-017 §H L7) : `formatDuration(0)` sur une
            étape sans borne annonçait « 0s » pour un travail dont on ne savait rien. */}
        <Show when={duration() !== undefined}>
          <span class="step-time">{formatDuration(duration() ?? 0)}</span>
        </Show>
      </summary>

      <Show when={open()}>
        <div class="step-blocks">
          <Show when={props.step.input}>
            <div class="step-block is-input">
              <span class="step-block-label">
                {copy.input} · {props.step.tool}
              </span>
              <pre class="step-block-body">{props.step.input}</pre>
            </div>
          </Show>
          <Show when={output()}>
            <div class="step-block is-output" classList={{ "is-failed": props.step.state === "failed" }}>
              <span class="step-block-label">{copy.output}</span>
              <pre class="step-block-body" classList={{ "is-empty": output()?.empty }}>
                {output()?.text}
              </pre>
            </div>
          </Show>
        </div>
      </Show>
    </details>
  )

  /**
   * L'infobulle enveloppe le `<details>`, **pas** le `<summary>`.
   *
   * Mesuré le 2026-11-20 dans le navigateur : un `summary` dont le parent n'est plus le `details` ne
   * déplie plus la ligne et ne prend plus le focus (`nestedToggled: false`, `nestedFocusable: false`,
   * contre `true` pour le même balisage à plat). Le pli natif ne cherche son contrôle que parmi les
   * enfants directs — l'envelopper dans le `<span>` de `ui/Tooltip` supprimerait le dépliage, donc
   * `AC-1` et l'accessibilité d'un coup. L'enveloppe vaut `display: contents` : elle n'a pas de boîte,
   * et le survol comme le focus du `summary` remontent jusqu'à elle.
   */
  return (
    <Show when={audit()} fallback={line()}>
      {/* `follow` (`D-0022`) : ces identifiants ne servent qu'à être recopiés, et une bulle ancrée à la
          fin d'une ligne large sortait de la fenêtre. Elle suit donc le curseur, et reste dans la vue. */}
      {(id) => <Tooltip label={auditLabel(id())} follow>{line()}</Tooltip>}
    </Show>
  )
}
