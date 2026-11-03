import { Shell } from "./shell/Shell"
import { Brand } from "./shell/Brand"
import { Rail } from "./screens/rail/Rail"
import { Home } from "./screens/home/Home"

/**
 * Le point de composition — état zéro assumé (2026-11-03).
 *
 * La coquille (ADR-015) porte quatre zones ; ce fichier en remplit deux : le rail et le contenu. Le
 * header n'est **pas** monté : sans session ouverte, il n'a rien à porter, et une barre qui affiche
 * le nom du chantier en cours est un bandeau de développeur, pas une interface.
 *
 * Ce que la coque fournit au rail et que le rail ne peut pas produire lui-même : l'**identité**
 * (`Brand` vit dans `shell/`, et un écran n'a pas le droit d'importer `shell/`) et les données.
 * Aujourd'hui il n'existe pas de couche `transport/` : le rail reçoit une liste vide et rend son
 * **état vide** — un des états obligatoires de la conception, pas un bouchon.
 */
export default function App() {
  return (
    <Shell
      rail={
        <Rail
          identity={
            <div class="rail-brand">
              <div class="rail-brand-row">
                <Brand size={24} />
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
    >
      <Home onNewSession={() => {}} onOpenFolder={() => {}} />
    </Shell>
  )
}
