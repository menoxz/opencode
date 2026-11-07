import { describe, expect, test } from "vitest"
import { markdown } from "./markdown"

/**
 * Les **blocs de code** clôturés par ```. La lecture vit dans `markdown-code.ts` ; ces tests passent par
 * `markdown` pour vérifier le branchement après l'extraction.
 */
describe("blocs de code", () => {
  test("la langue suit l ouverture et le corps est conserve tel quel", () => {
    const [block] = markdown("```ts\nconst a = 1\n  indenté\n```")
    if (block.kind !== "code") throw new Error("attendu : un bloc de code")
    expect(block.lang).toBe("ts")
    // L'indentation appartient au code : la perdre changerait ce que l'utilisateur a écrit.
    expect(block.text).toBe("const a = 1\n  indenté")
  })

  test("sans langue, le bloc reste un bloc", () => {
    const [block] = markdown("```\nls -la\n```")
    if (block.kind !== "code") throw new Error("attendu : un bloc de code")
    expect(block.lang).toBe("")
    expect(block.text).toBe("ls -la")
  })

  test("les lignes vides interieures sont conservees", () => {
    const [block] = markdown("```\na\n\nb\n```")
    if (block.kind !== "code") throw new Error("attendu : un bloc de code")
    expect(block.text).toBe("a\n\nb")
  })

  test("une cloture absente termine le bloc sans perdre le contenu", () => {
    const [block] = markdown("```sh\necho bonjour")
    if (block.kind !== "code") throw new Error("attendu : un bloc de code")
    expect(block.text).toBe("echo bonjour")
  })

  test("le bloc suit et precede du texte", () => {
    const result = markdown("avant\n```js\nx\n```\naprès")
    expect(result.map((block) => block.kind)).toEqual(["paragraph", "code", "paragraph"])
  })

  test("un tableau ne se glisse pas dans un bloc de code", () => {
    // Le `|` d'un tableau est du contenu tant qu'on est dans un bloc.
    const [block] = markdown("```md\n| a | b |\n|---|---|\n```")
    if (block.kind !== "code") throw new Error("attendu : un bloc de code")
    expect(block.text).toBe("| a | b |\n|---|---|")
  })
})
