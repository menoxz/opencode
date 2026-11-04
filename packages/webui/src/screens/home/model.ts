/**
 * Le modèle de l'écran d'accueil — **pur**, sans réactivité.
 *
 * Il ne contient que des libellés, et c'est volontaire : c'est le seul endroit où l'on peut vérifier
 * qu'aucun mot du harnais ne fuit à l'écran (`busy`, `part`, `tokens`, `guard`, `injection`,
 * `transport`, `session_id`…). Une règle de copie sans test finit en « Webui — reconstruction »
 * affiché à l'utilisateur, ce qui est arrivé le 2026-11-03.
 *
 * Ce que l'écran d'accueil doit dire, et rien de plus : ce qu'est une session, ce qu'il faut faire
 * pour en ouvrir une, et que rien ne part sans qu'on écrive.
 */

export type WelcomeCopy = {
  title: string
  /**
   * Le texte d'invite du champ. Il porte l'explication que l'ancien écran mettait dans un paragraphe :
   * `@` pour un dossier, `/` pour une commande. Dit à l'endroit où le geste se fait, il n'y a plus rien
   * à lire avant d'écrire.
   */
  placeholder: string
}

/**
 * Les mots qui n'ont rien à faire à l'écran : vocabulaire interne du harnais, ou identifiants de
 * code. La comparaison est faite sur des **mots entiers** — « particularité » contient « part » mais
 * n'est pas « part ».
 */
export const INTERNAL_WORDS = [
  "busy",
  "part",
  "parts",
  "token",
  "tokens",
  "guard",
  "injection",
  "transport",
  "session_id",
  "message_id",
  "webui",
  "sse",
  "sdk",
] as const

export function welcomeCopy(): WelcomeCopy {
  return {
    title: "What do you want to build?",
    placeholder: "Describe what you want to build. / commands, @ files or sessions",
  }
}

/** Vrai si le texte contient un mot interne, en mot entier et sans casse. */
export function hasInternalWord(text: string): boolean {
  const words = text.toLowerCase().match(/[a-z_]+/g) ?? []
  return words.some((word) => (INTERNAL_WORDS as readonly string[]).includes(word))
}
