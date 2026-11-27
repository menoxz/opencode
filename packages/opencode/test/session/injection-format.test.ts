import { describe, expect, test } from "bun:test"
import {
  formatGuardFiringLine,
  formatGuardFiringsBlock,
  formatInjectionBlock,
  formatInjectionHeader,
  formatInjectionLine,
} from "../../src/session/injection-format"

/**
 * Contrat de format des blocs fabriqués par le serveur.
 *
 * L'ancien test croisait ce format avec le parseur de la webui historique
 * (`packages/webui/src/injections.ts`), supprimé au refactor « webui : départ à
 * zéro » (a46b194c6). Le consommateur n'existe plus : le contrat est donc figé ici
 * en goldens exacts, ce qui garde la garantie qui comptait — une ligne mal formée
 * ne doit pas passer inaperçue — sans importer un module disparu.
 */
describe("context injection block", () => {
  test("renders the exact block the stream carries", () => {
    const text = formatInjectionBlock([
      { section: "core", label: "system prompt (PROMPT_CORE) · agent build", size: 5592 },
      { section: "env", label: "environment", size: 391 },
      { section: "guards", label: "6 globale(s) · 5 locale(s)", size: 132 },
    ])
    expect(text).toBe(
      [
        "Context injections · 3 section(s)",
        "- core: system prompt (PROMPT_CORE) · agent build · 5592 chars",
        "- env: environment · 391 chars",
        "- guards: 6 globale(s) · 5 locale(s) · 132 chars",
      ].join("\n"),
    )
  })

  test("keeps the label/detail separator the parser relied on", () => {
    const line = formatInjectionLine({ section: "guards", label: "6 globale(s) · 5 locale(s)", size: 132 })
    const parts = line.split(" · ")
    expect(parts[0]).toBe("- guards: 6 globale(s)")
    expect(parts[1]).toBe("5 locale(s)")
    expect(parts[2]).toBe("132 chars")
  })

  test("marks truncation explicitly", () => {
    const line = formatInjectionLine({
      section: "instructions",
      label: "instruction files · 3 source(s)",
      size: 27578,
      truncated: true,
    })
    expect(line).toBe("- instructions: instruction files · 3 source(s) · 27578 chars (truncated)")
  })

  test("header and line shapes", () => {
    expect(formatInjectionHeader(4)).toBe("Context injections · 4 section(s)")
    expect(formatInjectionLine({ section: "guards", label: "0 globale(s) · 0 locale(s)", size: 0 })).toBe(
      "- guards: 0 globale(s) · 0 locale(s) · 0 chars",
    )
  })

  test("an empty block is a header with zero sections, never a bogus section list", () => {
    expect(formatInjectionBlock([])).toBe("Context injections · 0 section(s)")
  })
})

/**
 * Aller-retour des tirs : la ligne doit rester exactement celle que le fil affiche,
 * icône et provenance comprises — une ligne absente ne produit aucune erreur, seulement
 * du silence.
 */
describe("guard firings block", () => {
  test("renders the exact firing block", () => {
    const text = formatGuardFiringsBlock([
      { origin: "global", name: "delegate-before-diving", reason: "tool_calls_in_turn>=10 (11)" },
      { origin: "project", name: "bash-loop", reason: "tool_calls.bash>=12 (14)" },
    ])
    expect(text).toBe(
      [
        "Guards fired · 2 tir(s)",
        "- 🛡 guard: global/delegate-before-diving · tool_calls_in_turn>=10 (11)",
        "- 🛡 guard: workspace/bash-loop · tool_calls.bash>=12 (14)",
      ].join("\n"),
    )
  })

  test("the line carries the icon and the origin prefix", () => {
    expect(formatGuardFiringLine({ origin: "project", name: "bash-loop", reason: "x" })).toBe(
      "- 🛡 guard: workspace/bash-loop · x",
    )
  })

  test("an empty firing list is a zero header", () => {
    expect(formatGuardFiringsBlock([])).toBe("Guards fired · 0 tir(s)")
  })
})
