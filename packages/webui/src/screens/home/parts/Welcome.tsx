import { Button } from "../../../ui/button"
import { Icon } from "../../../ui/icons"
import type { WelcomeCopy } from "../model"

/**
 * `Welcome` — le contenu de l'écran d'accueil : un titre, une phrase, deux actions.
 *
 * Trois choix de densité, et ils sont assumés :
 *  - **centré verticalement**, parce que l'écran n'a qu'un geste à proposer ; posé en haut, il
 *    laisserait deux tiers de fenêtre vides sous lui et se lirait comme une page inachevée ;
 *  - **une phrase, pas une liste** : ce qu'est une session se dit en une ligne, et une liste de
 *    bienfaits ferait de l'écran une plaquette ;
 *  - **deux actions, pas trois** : ouvrir une session, ou choisir un dossier. Tout le reste vit dans
 *    le rail.
 */
export function Welcome(props: { copy: WelcomeCopy; onNewSession: () => void; onOpenFolder?: () => void }) {
  return (
    <div class="home">
      <h1 class="home-title">{props.copy.title}</h1>
      <p class="home-body">{props.copy.body}</p>
      <div class="home-actions">
        <Button icon={<Icon name="new-session" />} onClick={props.onNewSession}>
          {props.copy.primary}
        </Button>
        <Button variant="quiet" icon={<Icon name="folder-plus" />} onClick={() => props.onOpenFolder?.()}>
          {props.copy.secondary}
        </Button>
      </div>
    </div>
  )
}
