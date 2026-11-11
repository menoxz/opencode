import { getJSON } from "./client"

/**
 * Les fournisseurs et leurs modèles, **réduits à ce qui se choisit**.
 *
 * `GET /provider` rend 234 fournisseurs avec, pour chacun, ses modèles complets (famille, capacités,
 * coûts, limites, en-têtes, variantes). Rien de tout cela ne sert à un sélecteur, et garder la réponse
 * brute reviendrait à porter plusieurs centaines de kilo-octets dans l'état de l'écran. La projection est
 * donc faite **ici**, à la frontière : le reste de l'application ne connaît que `{id, name, models}`.
 *
 * Deux décisions de produit, tirées de la mesure du 2026-11-04 :
 *  - **Seuls les fournisseurs connectés sont proposés.** Ils sont 8 (`connected`) sur 234 ; les autres
 *    n'ont pas de clé, donc les choisir produirait une erreur au premier message. Un sélecteur qui
 *    propose des choix qui échouent n'est pas un sélecteur.
 *  - **Le modèle par défaut du fournisseur est connu** (`default[providerID]`) : le sélecteur peut
 *    l'annoncer au lieu de laisser croire qu'aucun modèle n'est choisi.
 */
export type ProviderModel = { providerID: string; id: string; name: string; variants: string[] }
export type ProviderView = { id: string; name: string; models: ProviderModel[] }

export type ProviderListing = {
  providers: ProviderView[]
  /** Modèle par défaut par fournisseur : `{ deepseek: "deepseek-v4-pro" }`. */
  fallback: Record<string, string>
}

type RawModel = { id?: unknown; name?: unknown; variants?: unknown }
type RawProvider = { id?: unknown; name?: unknown; models?: unknown }

/** Extrait le dernier segment d'un identifiant de modèle (`openai/gpt-5` → `gpt-5`) pour l'affichage. */
function modelName(id: string, name: unknown): string {
  if (typeof name === "string" && name.trim().length > 0) return name
  const tail = id.split("/").pop()
  return tail && tail.length > 0 ? tail : id
}

export async function listProviders(signal?: AbortSignal): Promise<ProviderListing> {
  const raw = (await getJSON<unknown>("/provider", signal)) as {
    all?: unknown
    connected?: unknown
    default?: unknown
  }

  const connected = new Set(
    Array.isArray(raw.connected) ? raw.connected.filter((id): id is string => typeof id === "string") : [],
  )

  const fallback: Record<string, string> = {}
  if (raw.default && typeof raw.default === "object") {
    for (const [providerID, modelID] of Object.entries(raw.default as Record<string, unknown>)) {
      if (typeof modelID === "string") fallback[providerID] = modelID
    }
  }

  const all = Array.isArray(raw.all) ? (raw.all as RawProvider[]) : []
  const providers: ProviderView[] = []

  for (const entry of all) {
    if (typeof entry.id !== "string" || entry.id.length === 0) continue
    // Un fournisseur non connecté ne peut pas répondre : il n'entre pas dans la liste.
    if (connected.size > 0 && !connected.has(entry.id)) continue

    const models: ProviderModel[] = []
    if (entry.models && typeof entry.models === "object") {
      for (const [modelID, value] of Object.entries(entry.models as Record<string, RawModel>)) {
        const id = typeof value?.id === "string" ? value.id : modelID
        const variants =
          value?.variants && typeof value.variants === "object" ? Object.keys(value.variants as Record<string, unknown>) : []
        models.push({ providerID: entry.id, id, name: modelName(id, value?.name), variants })
      }
    }
    // Un fournisseur sans modèle n'a rien à choisir : il ne peut pas être le porteur d'un envoi.
    if (models.length === 0) continue

    providers.push({
      id: entry.id,
      name: typeof entry.name === "string" && entry.name.length > 0 ? entry.name : entry.id,
      models: models.sort((a, b) => a.name.localeCompare(b.name)),
    })
  }

  providers.sort((a, b) => a.name.localeCompare(b.name))
  return { providers, fallback }
}
