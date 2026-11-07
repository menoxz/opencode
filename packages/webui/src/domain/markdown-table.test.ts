import { describe, expect, test } from "vitest"
import { markdown } from "./markdown"

/**
 * Les **tableaux** Markdown. Le parsing vit dans `markdown-table.ts` ; ces tests passent par `markdown`
 * pour vérifier le branchement — un module correct mais jamais appelé ne rendrait rien.
 */
function blocks(text: string) {
  return markdown(text)
}

describe("tableaux", () => {
  test("un tableau simple devient un bloc table, pas un paragraphe", () => {
    const [block] = blocks("| outil | état |\n|---|---|\n| bash | done |\n| edit | failed |")
    expect(block.kind).toBe("table")
    if (block.kind !== "table") return
    expect(block.head).toHaveLength(2)
    expect(block.rows).toHaveLength(2)
    expect(block.head[0]).toEqual([{ kind: "text", text: "outil" }])
    expect(block.rows[0][1]).toEqual([{ kind: "text", text: "done" }])
  })

  test("l alignement vient des deux-points de la ligne de separation", () => {
    const [block] = blocks("| a | b | c | d |\n|:--|--:|:-:|---|\n| 1 | 2 | 3 | 4 |")
    if (block.kind !== "table") throw new Error("attendu : un tableau")
    expect(block.align).toEqual(["left", "right", "center", undefined])
  })

  test("les cellules gardent leur inline : code, gras, lien", () => {
    const [block] = blocks("| a |\n|---|\n| `x` **y** |")
    if (block.kind !== "table") throw new Error("attendu : un tableau")
    expect(block.rows[0][0].map((span) => span.kind)).toEqual(["code", "text", "strong"])
  })

  test("une prose contenant un pipe n est pas un tableau", () => {
    // Le vrai risque : `a | b` en phrase courante devenait deux cellules.
    const [block] = blocks("Utilise `a | b` pour dire ou logique.")
    expect(block.kind).toBe("paragraph")
  })

  test("un tableau sans ligne de separation reste du texte", () => {
    const [block] = blocks("| a | b |\n| 1 | 2 |")
    expect(block.kind).toBe("paragraph")
  })

  test("les lignes de corps s arretent a la premiere ligne sans pipe", () => {
    const result = blocks("| a |\n|---|\n| 1 |\nfin du paragraphe")
    expect(result[0].kind).toBe("table")
    if (result[0].kind !== "table") return
    expect(result[0].rows).toHaveLength(1)
    expect(result[1].kind).toBe("paragraph")
  })

  test("un tableau vide de corps reste un tableau", () => {
    const [block] = blocks("| a | b |\n|---|---|")
    if (block.kind !== "table") throw new Error("attendu : un tableau")
    expect(block.rows).toHaveLength(0)
  })
})
