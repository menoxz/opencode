import { For, Match, Switch, createMemo } from "solid-js"
import type { TurnEntry } from "../../../domain/thread"
import { ReasoningLine } from "./ReasoningLine"
import { StepLine } from "./StepLine"
import { TurnText } from "./TurnText"

/**
 * Les entrées d'un tour, rendues **à plat et dans l'ordre du serveur** (règle du 2026-11-08).
 *
 * Il n'y a plus ni bloc de trajectoire ni découpage en sections : chaque entrée apparaît à sa place —
 * raisonnement, texte, outil, texte, outil. C'est la lecture la plus simple et la plus fidèle : l'ordre
 * affiché est l'ordre reçu.
 *
 * Ce que ce composant apporte quand même, et qui n'est pas cosmétique : l'itération se fait sur des
 * **clés stables**, pas sur les valeurs. `<For>` réconcilie par valeur d'élément, et la projection recrée
 * un objet par étape à chaque événement (`elapsedMs` est recalculé) : sans clés, toutes les lignes étaient
 * détruites et reconstruites à chaque token — mesuré, 7 `details.step` et 6 `details.turn-reasoning`
 * remplacés en 12 secondes de flux. Avec les clés, la ligne garde son nœud et seul son contenu change.
 */
type StepEntry = Extract<TurnEntry, { kind: "step" }>
type ReasoningEntry = Extract<TurnEntry, { kind: "reasoning" }>
type TextEntry = Extract<TurnEntry, { kind: "text" }>

function keyOf(entry: TurnEntry, index: number): string {
  if (entry.kind === "step") return `step:${entry.step.id}`
  if (entry.kind === "reasoning") return `reasoning:${entry.block.id}`
  // Le texte n'a pas d'identifiant côté projection : l'index est la seule clé disponible. C'est stable
  // en pratique — un texte en cours de frappe est le dernier de la liste, donc son index ne bouge pas.
  return `text:${index}`
}

export function TraceList(props: {
  entries: readonly TurnEntry[]
  now?: () => number
  /** Le tour est en cours : le texte s'écrit au fil de l'eau (voir `TurnText`). */
  streaming?: boolean
  /** Le tour a été coupé par une interruption (D-0017) : ses lignes encore en cours disent `Stopped`. */
  interrupted?: boolean
  /** La clé du seul indicateur vivant de la session — voir `StepLine.liveId`, même contrat. */
  liveId?: string
  /**
   * Consomme la fraîcheur d'une part : vrai **une seule fois** dans la vie du fil (D-0009, M1).
   *
   * L'ensemble des parts déjà vues vit **au-dessus** de ce composant (`TurnWindow`). Le garder ici
   * aurait défait le correctif : un tour remonté remonte toutes ses lignes, et le remontage de
   * `TraceList` les aurait toutes déclarées neuves — leur fondu aurait rejoué à chaque défilement.
   */
  fresh?: (key: string) => boolean
}) {
  const keys = createMemo(() => props.entries.map(keyOf))
  const byKey = createMemo(() => new Map(props.entries.map((entry, index) => [keyOf(entry, index), entry] as const)))
  /**
   * La clé du **dernier** élément du tour — le seul que la coupure a pu laisser sans résultat (D-0018).
   *
   * Le serveur terminalise quand même ce qui était en cours au moment de l'arrêt : le `bash` coupé
   * revient `executed`, avec une sortie vide ou `exit unknown`. Sur toutes les lignes, `interrupted`
   * aurait dit `Stopped` à des étapes finies bien avant la coupe ; sur les seules lignes `running`,
   * il laissait ce pas-là afficher `done`. La frontière est donc la position dans le tour, pas l'état.
   */
  const lastKey = () => keys().at(-1) ?? ""

  return (
    <For each={keys()}>
      {(key) => {
        /**
         * Interrogé **à la création du nœud**, jamais dans le JSX : une lecture réactive rappellerait la
         * fonction à chaque rendu, la réponse passerait à `false` et le fondu s'interromprait.
         *
         * Le texte n'a pas de fraîcheur propre : son fondu est celui du tour (`.turn.is-fresh`, CSS).
         */
        const fresh = key.startsWith("text:") ? false : props.fresh?.(key) === true
        const entry = createMemo(() => byKey().get(key))
        const narrow = <K extends TurnEntry["kind"]>(kind: K) => {
          const value = entry()
          return value?.kind === kind ? (value as Extract<TurnEntry, { kind: K }>) : undefined
        }
        const step = createMemo((): StepEntry | undefined => narrow("step"))
        const reasoning = createMemo((): ReasoningEntry | undefined => narrow("reasoning"))
        const text = createMemo((): TextEntry | undefined => narrow("text"))
        /** Seule la dernière entrée reçoit la marque : les autres sont du passé, elles ne bougent plus. */
        const interrupted = createMemo(() => props.interrupted === true && key === lastKey())
        return (
          <Switch>
            <Match when={step()}>{(value) => <StepLine step={value().step} now={props.now} liveId={props.liveId} interrupted={interrupted()} fresh={fresh} />}</Match>
            <Match when={reasoning()}>{(value) => <ReasoningLine block={value().block} liveId={props.liveId} interrupted={interrupted()} fresh={fresh} />}</Match>
            <Match when={text()}>
              {(value) => (
                <TurnText text={value().text} role="assistant" streaming={props.streaming && !props.interrupted} />
              )}
            </Match>
          </Switch>
        )
      }}
    </For>
  )
}
