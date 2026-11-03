/* La porte d'entrée de l'écran de réglages.
   La coque (`app.tsx`) importe d'ici, pas des fichiers internes : déplacer une partie ne doit pas
   changer un import à l'extérieur de l'écran. */
export { Settings } from "./Settings"
export { AgentsSection } from "./parts/AgentsSection"
export { GeneralSection } from "./parts/GeneralSection"
export { McpSection } from "./parts/McpSection"
export { PluginsSection } from "./parts/PluginsSection"
export { ServerBlock } from "./parts/ServerBlock"
