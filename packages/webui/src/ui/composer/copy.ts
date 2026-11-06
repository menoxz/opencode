/**
 * Les mots de l'ecran de depart — partages par la primitive et par l'ecran.
 *
 * La copie vit ici et non dans `screens/home/model.ts` : une primitive (`ui/`) n'importe pas un ecran,
 * et le compositeur a besoin de ce texte d'invite (contrat de structure, ADR-014). L'ecran d'accueil le
 * reexporte, donc l'interface n'a qu'une source.
 */
export type WelcomeCopy = {
  title: string
  /** Le texte d'invite du champ : `@` pour un dossier, `/` pour une commande. */
  placeholder: string
}

export function welcomeCopy(): WelcomeCopy {
  return {
    title: "What do you want to build?",
    placeholder: "Describe what you want to build. / commands, @ files or sessions",
  }
}
