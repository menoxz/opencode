import { describe, expect, test } from "vitest"
import type { AgentSummary } from "../../transport/agents"
import { defaultAgent, defaultAgentModel, defaultAgentName } from "./defaults"

/**
 * L'agent et le modèle que le serveur applique quand rien n'est choisi. Les fixtures reprennent la
 * forme **mesurée** sur `GET /agent` le 2026-11-07 : 12 agents `primary`, aucun nommé « Default »,
 * `build` en tête avec la description « Default development agent ».
 */
function agent(name: string, mode: string, description = "", model?: { providerID: string; modelID: string }): AgentSummary {
  return { name, mode, description, model }
}

const REAL = [
  agent("build", "primary", "Default development agent", {
    providerID: "commandcode",
    modelID: "deepseek/deepseek-v4.1-flash",
  }),
  agent("autonome", "all", "Autonomous problem solver", {
    providerID: "opencode-go",
    modelID: "deepseek-v4.1-flash",
  }),
  agent("compaction", "primary", "Compacts the context"),
]

describe("defaultAgent", () => {
  test("celui qui se declare « Default » gagne sur l ordre de la liste", () => {
    const list = [agent("autonome", "all"), agent("build", "primary", "Default development agent")]
    expect(defaultAgent(list)?.name).toBe("build")
  })

  test("a defaut de mention « Default », le premier primary", () => {
    const list = [agent("autonome", "all"), agent("orchestrator", "primary"), agent("plan", "primary")]
    expect(defaultAgent(list)?.name).toBe("orchestrator")
  })

  test("a defaut de primary, le premier all", () => {
    expect(defaultAgent([agent("autonome", "all")])?.name).toBe("autonome")
  })

  test("une liste vide ne designe personne plutot qu un nom invente", () => {
    expect(defaultAgent([])).toBeUndefined()
    expect(defaultAgentName([])).toBeUndefined()
  })

  test("le cas reel mesure", () => {
    expect(defaultAgentName(REAL)).toBe("build")
  })
})

describe("defaultAgentModel", () => {
  test("le modele de l agent par defaut, pas celui du premier de la liste", () => {
    expect(defaultAgentModel(REAL)).toEqual({ providerID: "commandcode", modelID: "deepseek/deepseek-v4.1-flash" })
  })

  test("un agent sans modele rend undefined : c est une reponse normale", () => {
    // `compaction`, `summary`, `swarm`, `title` ne declarent pas de `model` (mesure du 2026-11-07).
    expect(defaultAgentModel([agent("compaction", "primary", "Default compactor")])).toBeUndefined()
  })

  test("liste vide : pas de modele", () => {
    expect(defaultAgentModel([])).toBeUndefined()
  })
})
