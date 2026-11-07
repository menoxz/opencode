import { describe, expect, test } from "vitest"
import { render } from "solid-js/web"
import { Markdown } from "./Markdown"

/**
 * Le **rendu** des tableaux et des blocs de code, tenu par le DOM.
 *
 * Les tests de `domain/markdown*.test.ts` vérifient le découpage ; ceux-ci vérifient les nœuds
 * réellement produits. Les deux sont nécessaires : un bloc bien parsé que `Markdown.tsx` ne rend pas
 * (cas d'un `switch` sans branche) passerait le premier test et laisserait un fil muet.
 */
function mount(text: string) {
  const root = document.createElement("div")
  document.body.appendChild(root)
  const dispose = render(() => <Markdown text={text} />, root)
  return { root, dispose }
}

describe("Markdown — tableau", () => {
  test("produit une vraie table, avec en-tete et cellules", () => {
    const { root, dispose } = mount("| outil | état |\n|---|---|\n| bash | done |\n| edit | failed |")
    expect(root.querySelector("table.md-table")).not.toBeNull()
    expect([...root.querySelectorAll("th")].map((node) => node.textContent)).toEqual(["outil", "état"])
    expect([...root.querySelectorAll("td")].map((node) => node.textContent)).toEqual([
      "bash",
      "done",
      "edit",
      "failed",
    ])
    // Le tableau ne doit pas être resté du texte brut.
    expect(root.querySelector("p.md-p")).toBeNull()
    dispose()
  })

  test("l alignement est porte par la cellule, pas par le tableau", () => {
    const { root, dispose } = mount("| a | b |\n|:--|--:|\n| 1 | 2 |")
    const cells = [...root.querySelectorAll("td")] as HTMLElement[]
    expect(cells[0].style.textAlign).toBe("left")
    expect(cells[1].style.textAlign).toBe("right")
    dispose()
  })

  test("une prose contenant un pipe reste une prose", () => {
    const { root, dispose } = mount("Utilise `a | b` pour dire ou logique.")
    expect(root.querySelector("table")).toBeNull()
    expect(root.querySelector("p.md-p")?.textContent).toContain("a | b")
    dispose()
  })
})

describe("Markdown — bloc de code", () => {
  test("produit un pre avec sa langue et son code intact", () => {
    const { root, dispose } = mount("```ts\nconst a = 1\n```")
    const pre = root.querySelector("pre.md-pre")
    expect(pre).not.toBeNull()
    expect(pre?.getAttribute("data-lang")).toBe("ts")
    expect(pre?.querySelector("code")?.textContent).toBe("const a = 1")
    dispose()
  })

  test("sans langue, aucun attribut data-lang n est pose", () => {
    const { root, dispose } = mount("```\nls -la\n```")
    expect(root.querySelector("pre.md-pre")?.hasAttribute("data-lang")).toBe(false)
    dispose()
  })

  test("le code conserve son indentation a l ecran", () => {
    const { root, dispose } = mount("```js\nif (x) {\n  y()\n}\n```")
    expect(root.querySelector("pre.md-pre code")?.textContent).toBe("if (x) {\n  y()\n}")
    dispose()
  })
})
