/**
 * `Welcome` — la phrase d'accueil, et rien de plus.
 *
 * L'ancien écran expliquait ce qu'est une session sur trois lignes et proposait deux boutons. Ce texte
 * n'apprenait rien à quelqu'un qui a déjà ouvert l'outil deux fois, et il occupait le centre de l'écran
 * — c'est-à-dire l'endroit où l'on veut écrire. Il reste **une ligne** : elle situe l'endroit, puis
 * s'efface derrière le champ.
 */
export function Welcome(props: { title: string; hint: string }) {
  return (
    <header class="home-welcome">
      <h1 class="home-title">{props.title}</h1>
      <p class="home-hint">{props.hint}</p>
    </header>
  )
}
