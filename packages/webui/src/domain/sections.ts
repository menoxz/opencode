import type { TurnEntry } from "./thread"

/**
 * La découpe d'un tour en **sections**, dans l'ordre réel du serveur.
 *
 * Défaut constaté le 2026-11-08 : le fil rendait une trajectoire unique pour tout le tour, puis les
 * textes à la fin. Un tour qui écrit, appelle un outil, écrit encore, rappelle un outil, se lisait donc
 * comme « un gros bloc d'outils » suivi de « tout le texte » — l'ordre des étapes était perdu à l'écran.
 *
 * La règle est celle d'un compte rendu : **un texte de l'agent clôt la trajectoire courante**. Les
 * entrées consécutives (`reasoning`, `step`) forment une section de trajectoire ; un `text` en forme une
 * à lui seul et ferme la précédente. Un nouveau bloc d'outils après un texte ouvre donc une nouvelle
 * trajectoire, au lieu de rejoindre celle d'avant.
 *
 * Un tour sans texte (raisonnement puis outils, sans conclusion) reste **une seule** trajectoire : c'est
 * la vérité de ce qu'il a fait.
 */
export type Section =
  | { kind: "trace"; entries: TurnEntry[] }
  | { kind: "text"; text: string }

export function sections(entries: readonly TurnEntry[]): Section[] {
  const out: Section[] = []
  let trace: TurnEntry[] = []

  const flush = () => {
    if (trace.length === 0) return
    out.push({ kind: "trace", entries: trace })
    trace = []
  }

  for (const entry of entries) {
    if (entry.kind === "text") {
      flush()
      out.push({ kind: "text", text: entry.text })
      continue
    }
    /**
     * Un raisonnement qui arrive **après un outil** ouvre la section suivante (demande du 2026-11-08).
     *
     * Constat à l'écran : chaque bloc d'outils finissait par une ligne « Reasoning » — le brouillon qui
     * prépare l'appel d'après se retrouvait donc collé à l'exécution d'avant. Le raisonnement appartient
     * à ce qu'il annonce, pas à ce qu'il suit. Une section commence donc par réfléchir, puis agit.
     */
    if (entry.kind === "reasoning" && trace.some((previous) => previous.kind === "step")) flush()
    trace.push(entry)
  }
  flush()
  return out
}

/** Clé stable d'une section, pour une liste indexée (`<For>` compare par identité). */
export function sectionKey(section: Section, index: number): string {
  if (section.kind === "text") return `text:${index}`
  const first = section.entries[0]
  if (!first) return `trace:${index}`
  const id = first.kind === "step" ? first.step.id : first.kind === "reasoning" ? first.block.id : String(index)
  return `trace:${id}`
}
