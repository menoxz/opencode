import type { TurnEntry } from "./thread"

/**
 * La découpe d'un tour en **sections**, dans l'ordre de lecture voulu.
 *
 * Le problème mesuré (2026-11-08), et il venait de l'ordre réel du flux : un tour émet
 * `reasoning → text → tool`. Le texte arrive donc **avant** l'exécution qu'il annonce. Découper « au
 * premier texte rencontré » séparait alors le raisonnement de l'action qu'il prépare — le défaut
 * constaté à l'écran.
 *
 * La règle est donc celle d'un compte rendu :
 *  - un texte suivi de travail est un **préambule** : il s'affiche *avant* le bloc ;
 *  - un texte sans travail après lui est une **conclusion** : il s'affiche *après* le bloc ;
 *  - raisonnements et étapes d'outils forment **un seul** bloc continu : ils ne se coupent jamais entre
 *    eux, et le texte ne les traverse pas.
 *
 * Chaque section de texte porte `at`, l'index de son entrée d'origine : c'est la clé d'identification.
 * Sans elle, un texte qui change de position au fil du flux serait considéré comme neuf et remonté.
 */
export type Section =
  | { kind: "trace"; entries: TurnEntry[] }
  | { kind: "text"; text: string; at: number }

export function sections(entries: readonly TurnEntry[]): Section[] {
  const out: Section[] = []
  let trace: TurnEntry[] = []
  // Textes rencontrés, en attente de savoir s'ils annoncent quelque chose : ils ne sont placés qu'au
  // moment où l'on sait s'ils sont suivis de travail (préambule) ou non (conclusion).
  let pending: Section[] = []

  const flushTrace = () => {
    if (trace.length === 0) return
    out.push({ kind: "trace", entries: trace })
    trace = []
  }
  const flushPending = () => {
    if (pending.length === 0) return
    out.push(...pending)
    pending = []
  }

  entries.forEach((entry, index) => {
    if (entry.kind === "text") {
      pending.push({ kind: "text", text: entry.text, at: index })
      return
    }
    // Du travail arrive : ce qui attendait était une annonce, donc il passe au-dessus du bloc.
    flushPending()
    trace.push(entry)
  })

  // Fin de tour : le travail d'abord, puis ce qui reste — la conclusion se lit après.
  flushTrace()
  flushPending()
  return out
}

/** Clé stable d'une section, pour une liste indexée (`<For>` compare par identité). */
export function sectionKey(section: Section, index: number): string {
  if (section.kind === "text") return `text:${section.at}`
  const first = section.entries[0]
  if (!first) return `trace:${index}`
  const id = first.kind === "step" ? first.step.id : first.kind === "reasoning" ? first.block.id : String(index)
  return `trace:${id}`
}
