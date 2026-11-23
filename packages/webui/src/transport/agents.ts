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
  /**
   * La couleur déclarée par la configuration de l'agent (`#RRGGBB` ou un nom de thème).
   *
   * `GET /agent` la sert (`Agent.Info.color`), `Session.Info` ne la porte pas : c'est la seule source
   * qui permette à une rangée de sous-agent de peindre son nom sans inventer une teinte (D-0031).
   */
  color?: string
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
    // Une couleur vide n'est pas une couleur : `color: ""` ferait échouer le test de forme hex et
    // masquerait le repli, donc on ne garde que les chaînes non vides.
    color: typeof value.color === "string" && value.color.length > 0 ? value.color : undefined,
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

/** Un agent et sa couleur configurée, sous-agents compris. */
export type AgentColor = { name: string; color?: string }

/**
 * La couleur configurée de **chaque** agent, sous-agents compris (`D-0031`).
 *
 * `listAgents` filtre `mode === "subagent"` pour le compositeur — or ce sont précisément ces agents
 * qu'une rangée de sous-agent affiche. Les déduire du même filtre viderait la seule vue qui en a
 * besoin ; la lecture reste bornée à `name`/`color`, le reste de la réponse n'est pas recopié.
 */
export async function listAgentColors(signal?: AbortSignal): Promise<AgentColor[]> {
  const raw = await getJSON<unknown>("/agent", signal)
  if (!Array.isArray(raw)) return []
  return raw.flatMap((entry) => {
    const agent = narrow(entry)
    return agent ? [{ name: agent.name, color: agent.color }] : []
  })
}
