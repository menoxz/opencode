import { Welcome } from "./parts/Welcome"
import { welcomeCopy } from "./model"

/**
 * `Home` — l'écran qu'on voit quand aucune session n'est ouverte.
 *
 * C'est un **écran**, pas un bouchon : il a une cible (« ouvrir une session, ou en choisir une »),
 * ses entrées (deux intentions), et ses états (ici, un seul — rien n'est en cours). Il remplace le
 * texte de chantier qui décrivait la reconstruction de l'interface au milieu de l'application.
 *
 * L'assembleur ne dessine rien : le contenu est dans `parts/Welcome.tsx`, les libellés dans
 * `model.ts` (ADR-014 règle 5).
 */
export function Home(props: { onNewSession: () => void; onOpenFolder?: () => void }) {
  return <Welcome copy={welcomeCopy()} onNewSession={props.onNewSession} onOpenFolder={props.onOpenFolder} />
}
