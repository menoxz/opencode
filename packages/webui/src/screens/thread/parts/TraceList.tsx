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
  /** La clé du seul indicateur vivant de la session — voir `StepLine.liveId`, même contrat. */
  liveId?: string
}) {
  const keys = createMemo(() => props.entries.map(keyOf))
  const byKey = createMemo(() => new Map(props.entries.map((entry, index) => [keyOf(entry, index), entry] as const)))

  return (
    <For each={keys()}>
      {(key) => {
        const entry = createMemo(() => byKey().get(key))
        const narrow = <K extends TurnEntry["kind"]>(kind: K) => {
          const value = entry()
          return value?.kind === kind ? (value as Extract<TurnEntry, { kind: K }>) : undefined
        }
        const step = createMemo((): StepEntry | undefined => narrow("step"))
        const reasoning = createMemo((): ReasoningEntry | undefined => narrow("reasoning"))
        const text = createMemo((): TextEntry | undefined => narrow("text"))
        return (
          <Switch>
            <Match when={step()}>{(value) => <StepLine step={value().step} now={props.now} liveId={props.liveId} />}</Match>
            <Match when={reasoning()}>{(value) => <ReasoningLine block={value().block} liveId={props.liveId} />}</Match>
            <Match when={text()}>
              {(value) => (
                <TurnText text={value().text} role="assistant" streaming={props.streaming} />
              )}
            </Match>
          </Switch>
        )
      }}
    </For>
  )
}
