import { Shell } from "./shell/Shell"
import { Brand } from "./shell/Brand"
import { Panel } from "./ui/panel"

/**
 * Le point de composition de l'application — état zéro assumé (2026-11-03).
 *
 * Tout l'écran historique a été supprimé : l'architecture précédente n'était pas réparable pièce par
 * pièce. Ce qui reste ici n'est pas une maquette de produit : c'est **la coquille** (ADR-015), montée
 * avec ses zones, et un contenu qui dit où en est la reconstruction.
 *
 * Les zones `rail`, `header`, `content`, `footer` sont les seuls points d'accroche : chaque écran à
 * écrire en remplira une, sans jamais redéfinir le cadre.
 */
export default function App() {
  return (
    <Shell
      rail={
        <div class="shell-rail">
          <div class="shell-brand">
            <Brand size={22} />
          </div>
          <div class="shell-brand-meta">
            <span class="shell-badge">v2 · harness</span>
          </div>
          <p class="shell-rail-note">
            Le rail accueillera les projets, les sessions et les outils. Aucun écran n'est encore écrit.
          </p>
        </div>
      }
      header={<span class="shell-title">Webui — reconstruction</span>}
    >
      <Panel title="Coquille en place">
        <p class="shell-note">
          L'interface précédente a été supprimée en entier le 2026-11-03. Les quatre zones de la
          coquille sont posées : <code>rail</code> 280 px, <code>header</code> 48 px,
          <code>content</code> à 780 px de lecture, <code>footer</code> libre, et un étage réservé aux
          feuilles.
        </p>
        <p class="shell-note">
          Les écrans se réécrivent dans <code>src/screens/</code>, sur les primitives de
          <code> src/ui/</code>, selon <code>src/screens/AGENTS.md</code>.
        </p>
      </Panel>
    </Shell>
  )
}
