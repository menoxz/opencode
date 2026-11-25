/**
 * La liste des mots internes au harnais qui n'ont rien à faire à l'écran, et le test qui la porte.
 *
 * Extraite de `model.ts` le 2026-11-25 pour tenir son plafond de 250 lignes ; la copie du fil la
 * réexpose sous son ancien nom, les tests et l'accueil gardant leurs imports.
 */
export const INTERNAL_WORDS = ["busy", "part", "parts", "token", "tokens", "guard", "injection", "transport", "sse", "sdk"] as const

export function hasInternalWord(text: string): boolean {
  const words = text.toLowerCase().match(/[a-z_]+/g) ?? []
  return words.some((word) => (INTERNAL_WORDS as readonly string[]).includes(word))
}
