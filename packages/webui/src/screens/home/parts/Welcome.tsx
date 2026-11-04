import { Show } from "solid-js"
import { Icon } from "../../../ui/icons"

/**
 * `Welcome` — l'en-tête de l'écran de départ : une marque, un titre, la version.
 *
 * Le titre est **centré au-dessus du champ**, pas dans un coin : à l'ouverture, il n'y a qu'un endroit où
 * regarder, et c'est celui où l'on écrit. Il ne raconte rien — la phrase d'explication a été retirée au
 * profit du texte d'invite du champ, qui dit la même chose (`/` commandes, `@` fichiers) à l'endroit
 * exact où le geste se fait.
 *
 * La pastille porte la **version du serveur** et non un mot de vitrine : c'est la seule information de
 * statut qui existe réellement ici, et elle sert quand une route manque.
 */
export function Welcome(props: { title: string; version?: string }) {
  return (
    <header class="home-welcome">
      <span class="home-mark" aria-hidden="true">
        <Icon name="globe" size={22} />
      </span>
      <h1 class="home-title">{props.title}</h1>
      <Show when={props.version}>
        <span class="home-badge">v{props.version}</span>
      </Show>
    </header>
  )
}
