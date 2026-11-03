import type { SettingsSection, SettingsSectionKey } from "../../settings"

/**
 * Le modèle de l'écran de réglages — **pur**, sans réactivité (ADR-014 : `model.ts` ne décide que du
 * contenu).
 *
 * Ce fichier ne redéfinit rien : les sections et leurs icônes viennent de `SettingsSection`, déjà
 * déclarées et testées dans `src/settings.ts`. Une table d'icônes locale serait une **seconde source
 * de vérité** — et la première panne de cet écran, le 2026-11-03, est venue exactement de là : une
 * icône inventée (`sliders`, `spark`) qui n'existe pas dans le jeu de formes, et un rendu qui lève
 * sur `undefined.name` au lieu d'afficher une page.
 */

/** L'état d'une section dans la navigation : ce qu'il faut pour la rendre, rien de plus. */
export type NavEntry = {
  key: SettingsSectionKey
  label: string
  hint: string
  icon: SettingsSection["icon"]
  active: boolean
}

export function navEntries(sections: SettingsSection[], active: SettingsSectionKey): NavEntry[] {
  return sections.map((section) => ({
    key: section.key,
    label: section.label,
    hint: section.hint,
    icon: section.icon,
    active: section.key === active,
  }))
}

/**
 * Le texte du pied, et seulement quand il apprend quelque chose.
 *
 * L'écran précédent répétait l'onglet ouvert : un pied qui redit ce qu'on lit déjà ne sert à rien.
 * Ici il ne dit qu'une chose, celle qu'on ne trouve pas ailleurs — que les valeurs sont écrites au
 * fur et à mesure, sauf une saisie en cours.
 */
export function footerNote(): string {
  return "Values are written to the configuration as you set them."
}
