import { For, Match, Switch, createMemo } from "solid-js"
import type { TurnEntry } from "../../../domain/thread"
import { ReasoningLine } from "./ReasoningLine"
import { StepLine } from "./StepLine"

/**
 * La trajectoire d'un tour, **indexée par identifiant d'entrée** (2026-11-08).
 *
 * Le défaut mesuré, à l'origine de ce qui clignotait encore : `<For>` réconcilie par valeur d'élément,
 * et la projection recrée un objet par étape à chaque événement — `elapsedMs` en est recalculé, donc
 * l'objet change même quand l'étape n'a pas bougé. Relevé sur 12 s de flux : **7 `details.step` et
 * 6 `details.turn-reasoning` retirés puis ré-ajoutés**, c'est-à-dire toutes les lignes d'outils de la
 * trajectoire détruites et reconstruites à chaque token.
 *
 * En itérant sur les **identifiants** (des chaînes stables) et en lisant l'entrée par un mémo, la ligne
 * garde son nœud ; seul son contenu (état, durée, sortie) se met à jour à l'intérieur.
 */
type StepEntry = Extract<TurnEntry, { kind: "step" }>
type ReasoningEntry = Extract<TurnEntry, { kind: "reasoning" }>

function keyOf(entry: TurnEntry, index: number): string {
  if (entry.kind === "step") return `step:${entry.step.id}`
  if (entry.kind === "reasoning") return `reasoning:${entry.block.id}`
  // `trace()` écarte les textes ; l'index n'est qu'un filet pour ne jamais rendre de clé vide.
  return `text:${index}`
}

export function TraceList(props: { entries: readonly TurnEntry[]; now?: () => number }) {
  const keys = createMemo(() => props.entries.map(keyOf))
  const byKey = createMemo(() => new Map(props.entries.map((entry, index) => [keyOf(entry, index), entry] as const)))

  return (
    <For each={keys()}>
      {(key) => {
        const entry = createMemo(() => byKey().get(key))
        const step = createMemo((): StepEntry | undefined => {
          const value = entry()
          return value?.kind === "step" ? value : undefined
        })
        const reasoning = createMemo((): ReasoningEntry | undefined => {
          const value = entry()
          return value?.kind === "reasoning" ? value : undefined
        })
        return (
          <Switch>
            <Match when={step()}>{(value) => <StepLine step={value().step} now={props.now} />}</Match>
            <Match when={reasoning()}>{(value) => <ReasoningLine block={value().block} />}</Match>
          </Switch>
        )
      }}
    </For>
  )
}
