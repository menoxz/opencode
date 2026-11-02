import { render } from "solid-js/web"
import App from "./app"
import { IconsGallery } from "./icons-gallery"

/**
 * L'entrée de l'interface.
 *
 * La planche d'icônes (ADR-011) n'est servie **qu'en développement** : c'est un instrument de revue
 * du jeu de formes, pas un écran du produit. La condition sur `import.meta.env.DEV` la retire du
 * bundle de production, donc elle ne peut pas y être atteinte par accident.
 */
const gallery = import.meta.env.DEV && window.location.pathname === "/icons"

const root = document.getElementById("root")
if (!root) throw new Error("élément #root introuvable")

render(() => (gallery ? <IconsGallery /> : <App />), root)
