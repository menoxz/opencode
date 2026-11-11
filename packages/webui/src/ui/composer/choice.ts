import { createMemo, createSignal } from "solid-js"
import type { AgentSummary } from "../../transport/agents"
import type { ProviderListing } from "../../transport/providers"
import type { ModelChoice } from "../../transport/config"
import { defaultAgentModel } from "./defaults"
import { DEFAULT_VARIANT, fitVariant, variantsOf } from "./variants"

/**
 * Le choix **modèle + variante de raisonnement**, tenu hors du rendu.
 *
 * Sorti de `Composer.tsx` le 2026-11-11 : ce fichier touchait le plafond de 250 lignes, et la règle du
 * paquet est qu'un fichier qui l'atteint se coupe. La coupe suit la frontière réelle — ce qui décide
 * *qui répond* d'un côté, ce qui compose et envoie de l'autre.
 *
 * Trois sources, dans cet ordre : le choix explicite de l'utilisateur, le modèle de l'agent choisi,
 * celui du serveur. Changer de modèle **remet la variante à `default`** : les variantes sont déclarées
 * par modèle, et garder `max` en passant à un modèle qui ne le déclare pas ferait échouer le tour.
 */
export function createModelChoice(props: {
  /** Accesseurs, **pas** des valeurs : lus à la création, ils resteraient vides — la liste des
   *  fournisseurs arrive après le montage du compositeur (relevé le 2026-11-11 sur un fil : la pastille
   *  restait sur « Loading models… » alors que le menu était déjà rempli). */
  agents: () => AgentSummary[]
  providers: () => ProviderListing | undefined
  /** Le modèle que le serveur applique quand personne n'en impose un. */
  defaultModel: () => ModelChoice | undefined
  /** L'agent choisi, lu à l'appel : le choix du modèle en dépend. */
  agent: () => string | undefined
}) {
  const [picked, setPickedRaw] = createSignal<ModelChoice>()
  const [variant, setVariant] = createSignal<string>(DEFAULT_VARIANT)

  /**
   * Le dernier repli : un modèle **réel** pris dans la liste des fournisseurs.
   *
   * La pastille affichait « Server default » quand `config.model` n'était pas encore connu — donc au
   * premier chargement, et l'utilisateur lisait un réglage au lieu d'un modèle (constat du 2026-11-11).
   * `GET /provider` publie `default[providerID]` et, à défaut, chaque fournisseur liste ses modèles :
   * il y a toujours de quoi nommer ce qui répondra.
   */
  const fromListing = createMemo<ModelChoice | undefined>(() => {
    const listing = props.providers()
    if (!listing) return undefined
    for (const provider of listing.providers) {
      const modelID = listing.fallback[provider.id] ?? provider.models[0]?.id
      if (modelID) return { providerID: provider.id, modelID }
    }
    return undefined
  })

  const model = createMemo(() => {
    const explicit = picked()
    if (explicit) return explicit
    const name = props.agent()
    if (name) {
      const chosen = props.agents().find((entry) => entry.name === name)
      if (chosen?.model) return chosen.model
    }
    return props.defaultModel() ?? defaultAgentModel(props.agents()) ?? fromListing()
  })

  /** Les variantes du modèle courant, `default` en tête — vide s'il n'en déclare aucune. */
  const variants = createMemo(() => variantsOf(props.providers(), model()))

  /** La variante réellement applicable : un choix devenu invalide retombe sur `default`. */
  const active = createMemo(() => fitVariant(variant(), variants()))

  return {
    model,
    variants,
    variant: active,
    setPicked: (next: ModelChoice) => {
      setPickedRaw(next)
      setVariant(DEFAULT_VARIANT)
    },
    /** Changer d'agent change le modèle : la variante ne survit pas au changement. */
    resetVariant: () => setVariant(DEFAULT_VARIANT),
    /** Revenir au modèle de l'agent après un choix explicite : même remise à zéro de la variante. */
    clearPicked: () => {
      setPickedRaw(undefined)
      setVariant(DEFAULT_VARIANT)
    },
    /**
     * Aligner le choix sur une session **existante** : le modèle et sa variante viennent de son dernier
     * message. Distinct de `setPicked`, qui remet la variante à zéro — ici on veut justement la garder.
     */
    setSession: (next: ModelChoice, chosen?: string) => {
      setPickedRaw(next)
      setVariant(chosen ?? DEFAULT_VARIANT)
    },
    setVariant,
  }
}
