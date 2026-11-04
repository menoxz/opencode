import { getJSON } from "./client"

/**
 * Le modèle que le serveur applique **quand l'écran n'en impose aucun** — `GET /config`.
 *
 * Sans lui, la pastille du compositeur affichait « le premier fournisseur qui déclare un défaut » : une
 * valeur voisine, pas la valeur réelle. `config.model` est la source exacte (relevé le 2026-11-04 :
 * `commandcode/deepseek/deepseek-v4.1-flash`).
 *
 * La forme varie selon la version — chaîne `providerID/modelID` ou objet déjà décomposé — et le
 * découpage se fait au **premier** slash : l'identifiant de modèle peut lui-même en contenir un
 * (`commandcode` + `deepseek/deepseek-v4.1-flash`).
 */
export type ModelChoice = { providerID: string; modelID: string }

export function parseModel(value: unknown): ModelChoice | undefined {
  if (typeof value === "object" && value !== null) {
    const raw = value as Record<string, unknown>
    const providerID = typeof raw.providerID === "string" ? raw.providerID : ""
    const modelID = typeof raw.modelID === "string" ? raw.modelID : ""
    return providerID.length > 0 && modelID.length > 0 ? { providerID, modelID } : undefined
  }
  if (typeof value !== "string") return undefined
  const slash = value.indexOf("/")
  if (slash <= 0 || slash === value.length - 1) return undefined
  return { providerID: value.slice(0, slash), modelID: value.slice(slash + 1) }
}

export async function readDefaultModel(signal?: AbortSignal): Promise<ModelChoice | undefined> {
  const raw = (await getJSON<unknown>("/config", signal)) as { model?: unknown }
  return parseModel(raw?.model)
}
