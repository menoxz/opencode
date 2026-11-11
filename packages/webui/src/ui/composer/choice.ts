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
  agents: AgentSummary[]
  providers?: ProviderListing
  /** Le modèle que le serveur applique quand personne n'en impose un. */
  defaultModel?: ModelChoice
  /** L'agent choisi, lu à l'appel : le choix du modèle en dépend. */
  agent: () => string | undefined
}) {
  const [picked, setPickedRaw] = createSignal<ModelChoice>()
  const [variant, setVariant] = createSignal<string>(DEFAULT_VARIANT)

  const model = createMemo(() => {
    const explicit = picked()
    if (explicit) return explicit
    const name = props.agent()
    if (name) {
      const chosen = props.agents.find((entry) => entry.name === name)
      if (chosen?.model) return chosen.model
    }
    return props.defaultModel ?? defaultAgentModel(props.agents)
  })

  /** Les variantes du modèle courant, `default` en tête — vide s'il n'en déclare aucune. */
  const variants = createMemo(() => variantsOf(props.providers, model()))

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
    setVariant,
  }
}
