import { createMemo, createSignal } from "solid-js"
import type { AgentSummary } from "../../transport/agents"
import type { ModelChoice } from "../../transport/config"
import type { ProviderListing } from "../../transport/providers"
import { citedAttachments, type Attachment } from "../../domain/attachments"
import { NO_RECALL, type RecallState } from "./history"
import { createModelChoice } from "./choice"

/**
 * Tout ce qu'une **saisie** porte d'un bout à l'autre : le texte, les pièces jointes, l'agent, le modèle
 * et la variante de raisonnement.
 *
 * Deux raisons de tenir cet état hors de `Composer.tsx` :
 *  - le plafond de 250 lignes (contrat de structure, `structure.test.ts`) : la remise à zéro au
 *    changement de session y a poussé le fichier à 275 lignes ;
 *  - la remise à zéro devient **une seule fonction** (`reset`), au lieu d'une liste de setters recopiée
 *    dans le composant — et c'est la règle qui manquait le 2026-11-11 : en naviguant d'une session à
 *    l'autre, la saisie gardait texte, pièces jointes, agent, modèle et variante de la précédente,
 *    parce que le compositeur ne recevait même pas l'identifiant de la session.
 */
export function createComposerState(props: {
  agents: () => AgentSummary[]
  providers: () => ProviderListing | undefined
  defaultModel: () => ModelChoice | undefined
}) {
  const [text, setText] = createSignal("")
  const [attached, setAttached] = createSignal<Attachment[]>([])
  const [rejected, setRejected] = createSignal<string>()
  const [cursor, setCursor] = createSignal(0)
  /** `-1` tant qu'on écrit du neuf (voir `history.ts`). */
  const [recall, setRecall] = createSignal<RecallState>(NO_RECALL)
  const [dismissedAt, setDismissedAt] = createSignal<number>()
  const [agent, setAgent] = createSignal<string>()

  const choice = createModelChoice({
    agents: props.agents,
    providers: props.providers,
    defaultModel: props.defaultModel,
    agent,
  })

  // Le jeton `[[nom]]` dans le texte est la seule source de vérité : l'effacer retire la pièce jointe.
  const files = createMemo(() => citedAttachments(text(), attached()))

  /** Vide **toute** la saisie : rien de ce qu'une session porte ne doit survivre à un changement de session. */
  const reset = () => {
    setText("")
    setAttached([])
    setRejected()
    setCursor(0)
    setRecall(NO_RECALL)
    setDismissedAt()
    setAgent()
    choice.clearPicked()
  }

  return {
    text,
    setText,
    attached,
    setAttached,
    rejected,
    setRejected,
    cursor,
    setCursor,
    recall,
    setRecall,
    dismissedAt,
    setDismissedAt,
    agent,
    setAgent,
    choice,
    model: choice.model,
    variants: choice.variants,
    variant: choice.variant,
    files,
    reset,
  }
}
