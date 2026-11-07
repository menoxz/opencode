import type { AgentSummary } from "../../transport/agents"
import type { ModelChoice } from "../../transport/config"

/**
 * Ce que le serveur applique **quand l'utilisateur n'a rien choisi** — l'agent par défaut et son modèle.
 *
 * Pourquoi ce module : les deux pastilles du compositeur affichaient un libellé de repli
 * (`Default agent`, `Server default`) au lieu du nom réel. Or ces deux valeurs existent côté serveur,
 * mesurées le 2026-11-07 sur `GET /agent` :
 *
 * - aucun agent ne s'appelle « Default » ; c'est **`build`** qui porte la description
 *   « Default development agent » et arrive en tête des `primary` ;
 * - `build` déclare `model: commandcode/deepseek/deepseek-v4.1-flash`, égal à `config.model`.
 *
 * Une seule définition, partagée par les deux pastilles : deux calculs séparés finiraient par désigner
 * deux agents différents, et l'utilisateur lirait un nom que l'envoi ne respecterait pas.
 */

/** L'agent que le serveur prendra : celui marqué « Default », sinon le premier `primary`. */
export function defaultAgent(agents: readonly AgentSummary[]): AgentSummary | undefined {
  return (
    agents.find((agent) => /^default\b/i.test(agent.description.trim())) ??
    agents.find((agent) => agent.mode === "primary") ??
    agents.find((agent) => agent.mode === "all")
  )
}

/** Son nom, ou `undefined` tant que la liste n'est pas chargée — l'appelant décide du repli. */
export function defaultAgentName(agents: readonly AgentSummary[]): string | undefined {
  return defaultAgent(agents)?.name
}

/**
 * Le modèle que cet agent imposera. Tous n'en déclarent pas : `compaction`, `summary`, `swarm` et
 * `title` n'ont pas de `model`, donc `undefined` est une réponse normale, pas une erreur.
 */
export function defaultAgentModel(agents: readonly AgentSummary[]): ModelChoice | undefined {
  return defaultAgent(agents)?.model
}
