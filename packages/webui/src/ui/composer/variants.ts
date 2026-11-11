import type { ProviderListing } from "../../transport/providers"
import type { ModelChoice } from "../../transport/config"

/**
 * Les **variantes de raisonnement** d'un modèle — `default`, `high`, `max`, … selon le fournisseur.
 *
 * Le serveur les déclare par modèle (`model.variants`, relevé dans `GET /provider` ; `provider.ts:1652`
 * les remplit aussi depuis la configuration `provider.<id>.models.<id>.variants`). Le champ `variant` du
 * message est accepté par `PromptInput` (`prompt.ts:3283`) et le TUI l'expose déjà d'un raccourci — le
 * webui, lui, ne l'exposait pas du tout : impossible de demander plus de raisonnement depuis l'écran.
 *
 * `default` n'est pas une variante déclarée : c'est l'absence de choix. On l'ajoute donc en tête de
 * liste et on l'envoie **pas** au serveur, pour qu'« aucun choix » reste explicite dans la requête.
 */
export const DEFAULT_VARIANT = "default"

/** Le libellé d'une variante : `default` se dit « Reasoning » sur la pastille, jamais « défaut ». */
export function variantLabel(variant: string): string {
  return variant === DEFAULT_VARIANT ? "Reasoning" : variant
}

/**
 * Les variantes offertes pour le modèle choisi, `default` en tête.
 *
 * Une liste vide signifie que le modèle n'en déclare aucune : le sélecteur le dit au lieu de proposer
 * un choix qui ne changerait rien.
 */
export function variantsOf(listing: ProviderListing | undefined, model: ModelChoice | undefined): string[] {
  if (!listing || !model) return []
  const provider = listing.providers.find((entry) => entry.id === model.providerID)
  const found = provider?.models.find((entry) => entry.id === model.modelID)
  if (!found || found.variants.length === 0) return []
  return [DEFAULT_VARIANT, ...found.variants]
}

/**
 * Ramène un choix à ce que le modèle accepte : changer de modèle peut rendre la variante courante
 * invalide (`max` n'existe pas partout), et envoyer une variante inconnue ferait échouer le tour.
 */
export function fitVariant(variant: string, options: string[]): string {
  if (options.length === 0) return DEFAULT_VARIANT
  return options.includes(variant) ? variant : DEFAULT_VARIANT
}

/** Ce qui part réellement dans la requête : rien pour `default`, la variante sinon. */
export function variantRequest(variant: string): string | undefined {
  return variant === DEFAULT_VARIANT ? undefined : variant
}
