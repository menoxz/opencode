import { Shell } from "./shell/Shell"
import { Brand } from "./shell/Brand"
import { Panel } from "./ui/panel"
import { Rail } from "./screens/rail/Rail"

/**
 * Le point de composition — état zéro assumé (2026-11-03).
 *
 * La coquille (ADR-015) porte quatre zones ; ce fichier n'en remplit qu'une : le rail. Le contenu
 * reste un panneau d'explication tant qu'aucun écran n'est écrit.
 *
 * Ce que la coque fournit au rail et que le rail ne peut pas produire lui-même : l'**identité**
 * (`Brand` vit dans `shell/`, et un écran n'a pas le droit d'importer `shell/`), et les données.
 * Aujourd'hui il n'existe pas de couche `transport/` : le rail reçoit donc une liste vide, et rend
 * son **état vide** — qui est un des cinq états obligatoires de la conception, pas un bouchon.
 */
export default function App() {
  return (
    <Shell
      rail={
        <Rail
          identity={
            <div class="rail-brand">
              <div class="rail-brand-row">
                <Brand size={22} />
              </div>
              <span class="rail-version">v2</span>
            </div>
          }
          groups={[]}
          state="ready"
          account="local"
          onNewSession={() => {}}
          onSelectSession={() => {}}
          onToggleProject={() => {}}
          onShowMore={() => {}}
          onSettings={() => {}}
        />
      }
      header={<span class="shell-title">Webui — reconstruction</span>}
    >
      <Panel title="Coquille en place">
        <p class="shell-note">
          L'interface précédente a été supprimée en entier le 2026-11-03. La coquille porte ses quatre
          zones, et le rail est écrit : identité, action principale, outils, navigation, compte.
        </p>
        <p class="shell-note">
          Il ne manque que la couche de données : sans <code>transport/</code>, le rail affiche son
          état vide — un des cinq états prévus, pas un bouchon.
        </p>
      </Panel>
    </Shell>
  )
}
