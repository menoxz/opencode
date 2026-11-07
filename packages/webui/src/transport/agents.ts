import { getJSON } from "./client"
import { parseModel } from "./config"

/**
 * Les agents disponibles — `GET /agent`.
 *
 * **Réduit à la lecture.** La route rend 1 171 386 octets (mesuré le 2026-11-03) : elle porte, pour
 * chaque agent, ses permissions complètes, sa température, ses options de fournisseur. L'écran n'a
 * besoin que de quatre choses pour proposer un choix : un nom, une description, un mode, et le modèle
 * que cet agent appliquera. Tout le reste reste sur le serveur — un client qui embarque un mégaoctet
 * pour remplir un `<select>` a un problème de conception, pas de bande passante.
 *
 * `hidden` existe dans la réponse : un agent masqué n'a pas à apparaître dans un choix.
 *
 * `model` est ce qui permet à la pastille de dire la vérité : choisir un agent choisit son modèle
 * (relevé le 2026-11-04 — `plan` porte `commandcode/deepseek/deepseek-v4.1-flash`, `architect`
 * `opencode-go/deepseek-v4.1-flash`). Sept agents n'en portent pas : le serveur décide alors.
 */
export type AgentSummary = {
  name: string
  description: string
  /** `primary` (on lui parle), `subagent` (il est appelé), `all`. */
  mode: string
  /** Le modèle que l'agent applique s'il n'est pas contredit par le compositeur. */
  model?: { providerID: string; modelID: string }
}

function narrow(raw: unknown): AgentSummary | undefined {
  if (typeof raw !== "object" || raw === null) return undefined
  const value = raw as Record<string, unknown>
  const name = typeof value.name === "string" ? value.name : ""
  if (name.length === 0) return undefined
  if (value.hidden === true) return undefined
  return {
    name,
    description: typeof value.description === "string" ? value.description : "",
    mode: typeof value.mode === "string" ? value.mode : "primary",
    // `model` est déclaré dans `AgentSummary` et envoyé par `/agent`, mais n'était **pas recopié** ici :
    // le client ne l'a jamais eu, et la pastille de modèle du compositeur retombait sur « Server
    // default » même quand l'agent en imposait un (mesuré le 2026-11-07 : `build` déclare
    // `commandcode/deepseek/deepseek-v4.1-flash`).
    model: parseModel(value.model),
  }
}

/** Les agents qu'on peut adresser — les sous-agents ne se choisissent pas depuis le fil. */
export async function listAgents(signal?: AbortSignal): Promise<AgentSummary[]> {
  const raw = await getJSON<unknown>("/agent", signal)
  if (!Array.isArray(raw)) return []
  return raw
    .map(narrow)
    .filter((agent): agent is AgentSummary => agent !== undefined)
    .filter((agent) => agent.mode !== "subagent")
}
