import { describe, expect, test } from "vitest"
import {
  stepFailure,
  stepMetric,
  stepObject,
  stepOutput,
  toolFamily,
  toolVerb,
} from "./step-identity"

/**
 * L'identité d'une sortie d'outil se vérifie sans DOM : c'est le point du module. Ces tests
 * verrouillent les trois décisions des fiches (`docs/web-ui/IDENTITE-SORTIES-OUTILS.md`) qui se
 * perdaient dans le rendu.
 */
describe("toolFamily", () => {
  test("le nom exact gagne sur le préfixe", () => {
    // `tasks` tombait dans la famille `task` (délégation) à cause de `includes`.
    expect(toolFamily("tasks")).toBe("list")
    expect(toolFamily("task")).toBe("bot")
    expect(toolFamily("terminal-output")).toBe("terminal")
  })

  test("les familles ajoutees ne tombent plus dans puzzle", () => {
    expect(toolFamily("mcp")).toBe("grid")
    expect(toolFamily("compact")).toBe("archive")
    expect(toolFamily("environment")).toBe("image")
    expect(toolFamily("session-info")).toBe("sliders")
  })

  test("l inconnu garde une icone plutot que rien", () => {
    expect(toolFamily("un-outil-inexistant")).toBe("puzzle")
  })

  test("les familles par prefixe restent couvertes", () => {
    // D-0020 : `bash`/`shell` portent le carré à invite ; `pty`/`exec` gardent le terminal générique.
    expect(toolFamily("bash")).toBe("square-terminal")
    expect(toolFamily("shell")).toBe("square-terminal")
    expect(toolFamily("exec")).toBe("terminal")
    expect(toolFamily("grep")).toBe("search")
    expect(toolFamily("edit")).toBe("pencil")
    expect(toolFamily("webfetch")).toBe("globe")
    expect(toolFamily("problem")).toBe("puzzle")
  })
})

describe("toolVerb", () => {
  test("un verbe au present, jamais le nom de l outil", () => {
    expect(toolVerb("bash")).toBe("runs")
    expect(toolVerb("read")).toBe("reads")
    expect(toolVerb("task")).toBe("delegates")
  })

  test("inspect_batch s annonce comme Explorer", () => {
    // Demande utilisateur du 2026-11-07 : le lot de lectures groupees se lit « Explorer », pas
    // « runs » (le defaut) ni « inspects ».
    expect(toolVerb("inspect_batch")).toBe("Explorer")
  })

  test("l inconnu a un verbe par defaut", () => {
    expect(toolVerb("inconnu")).toBe("runs")
  })
})

describe("stepObject", () => {
  test("le titre du serveur est prefere quand il informe", () => {
    expect(stepObject({ tool: "bash", title: "bun test", input: "x" })).toBe("bun test")
  })

  test("un titre egal au nom de l outil cede la place a l entree", () => {
    expect(stepObject({ tool: "read", title: "read", input: "src/index.ts" })).toBe("src/index.ts")
  })

  test("a defaut, le nom de l outil reste affiche plutot que vide", () => {
    expect(stepObject({ tool: "glob", title: "glob" })).toBe("glob")
  })

  test("le prefixe technique du titre est retire", () => {
    // Le serveur titre `bash: npm test` ; le verbe dit deja « runs », le prefixe n ajoute rien.
    expect(stepObject({ tool: "bash", title: "bash: npm test" })).toBe("npm test")
    expect(stepObject({ tool: "read", title: "read: src/index.ts" })).toBe("src/index.ts")
  })

  test("un lot n a pas d objet : sa metrique dit tout", () => {
    // Demande du 2026-11-07 : retirer `inspect_batch:` de l affichage. Le titre du serveur ne fait que
    // repeter `stepMetric` (`8 actions`), donc la ligne se lit « Explorer · 8 actions ».
    expect(stepObject({ tool: "inspect_batch", title: "inspect_batch: 8 action(s), 0 error(s), 0 empty, 0 skipped" })).toBe("")
  })
})

describe("stepFailure", () => {
  test("seul un echec porte un message", () => {
    expect(stepFailure({ state: "executed", output: "ok" })).toBeUndefined()
    expect(stepFailure({ state: "running", output: "ok" })).toBeUndefined()
  })

  test("la premiere ligne non vide, bornee a une ligne", () => {
    const long = "x".repeat(200)
    const got = stepFailure({ state: "failed", output: `\n\n  ${long}\nsuite` })
    expect(got?.endsWith("…")).toBe(true)
    expect(got?.length).toBeLessThanOrEqual(120)
    expect(got?.startsWith("xxx")).toBe(true)
  })

  test("un echec sans message le dit, il ne rend pas une ligne vide", () => {
    expect(stepFailure({ state: "failed", output: "" })).toBe("failed without a message")
    expect(stepFailure({ state: "failed" })).toBe("failed without a message")
  })
})

describe("stepOutput", () => {
  test("une execution en cours n a pas de sortie", () => {
    expect(stepOutput({ state: "running", output: "partiel", tool: "bash" })).toBeUndefined()
    expect(stepOutput({ state: "pending", tool: "bash" })).toBeUndefined()
  })

  test("une sortie vide se dit, elle ne disparait pas", () => {
    const got = stepOutput({ state: "executed", output: "", tool: "grep" })
    expect(got?.empty).toBe(true)
    expect(got?.text).toBe("searches nothing")
  })

  test("une sortie pleine est rendue telle quelle", () => {
    const got = stepOutput({ state: "executed", output: "  ok  ", tool: "bash" })
    expect(got).toEqual({ text: "ok", empty: false })
  })

  test("un echec garde son message, pas un texte de remplacement", () => {
    expect(stepOutput({ state: "failed", output: "", tool: "bash" })).toBeUndefined()
  })
})

/**
 * La métrique primaire : un chiffre par domaine, et **rien** quand le domaine n'a pas de compteur
 * vérifiable. Les unités viennent de `domain/step-meta.ts`, mesurées sur une session réelle.
 */
describe("stepMetric", () => {
  test("glob compte des fichiers", () => {
    expect(stepMetric({ tool: "glob", state: "executed", meta: { count: 100 } })).toBe("100 files")
    expect(stepMetric({ tool: "glob", state: "executed", meta: { count: 1 } })).toBe("1 file")
  })

  test("write dit s il a cree ou ecrase", () => {
    expect(stepMetric({ tool: "write", state: "executed", meta: { exists: false } })).toBe("created")
    expect(stepMetric({ tool: "write", state: "executed", meta: { exists: true } })).toBe("overwritten")
  })

  test("un lot dit ses actions, ses echecs et ses vides", () => {
    expect(stepMetric({ tool: "inspect_batch", state: "executed", meta: { actions: 8, failed: 0, empty: 0 } })).toBe(
      "8 actions",
    )
    expect(stepMetric({ tool: "inspect_batch", state: "executed", meta: { actions: 4, failed: 2, empty: 1 } })).toBe(
      "4 actions · 2 failed · 1 empty",
    )
  })

  test("un bash ne dit rien quand le code de sortie est 0", () => {
    // `done` le dit deja : un `exit 0` sur chaque ligne serait du bruit.
    expect(stepMetric({ tool: "bash", state: "executed", meta: { exit: 0 } })).toBeUndefined()
    expect(stepMetric({ tool: "bash", state: "executed", meta: { exit: 2 } })).toBe("exit 2")
  })

  test("read n a pas de compteur, donc pas de metrique", () => {
    // Mesure : `loaded` est un tableau et `preview` le debut du contenu, pas des nombres.
    expect(stepMetric({ tool: "read", state: "executed", meta: { count: 1 } })).toBeUndefined()
  })

  test("une sortie tronquee se signale", () => {
    expect(stepMetric({ tool: "bash", state: "executed", meta: { truncated: true } })).toBe("truncated")
  })

  test("sans meta, aucune metrique inventee", () => {
    expect(stepMetric({ tool: "glob", state: "executed" })).toBeUndefined()
  })
})
