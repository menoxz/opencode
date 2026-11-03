import { Panel } from "./ui/panel"

/**
 * La coquille de la webui — état zéro assumé (2026-11-03).
 *
 * Tout l'écran historique a été supprimé : l'architecture précédente n'était pas réparable, et la
 * reconstruire par morceaux revenait à la conserver. Ce qui reste ici n'est pas une maquette : c'est
 * le point d'entrée qui permet à `vite` de servir une page pendant que les écrans se réécrivent,
 * dans l'ordre d'ADR-014.
 */
export default function App() {
  return (
    <main class="shell">
      <Panel title="Webui — reconstruction">
        <p class="shell-note">
          L'interface précédente a été supprimée en entier le 2026-11-03. Les écrans se réécrivent dans
          <code> src/screens/</code>, sur les primitives de <code>src/ui/</code>.
        </p>
      </Panel>
    </main>
  )
}
