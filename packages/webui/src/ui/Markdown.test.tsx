import { describe, expect, test } from "vitest"
import { createSignal } from "solid-js"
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

describe("Markdown — le texte qui grandit garde ses nœuds", () => {
  /**
   * Le défaut du 2026-11-11, tenu par la mesure : un texte qui s'allonge ne doit **rien retirer** du
   * DOM. Le rendu précédent passait par `<For>` (comparaison par identité) et par un `<Show keyed>`
   * chez l'appelant : chaque rafraîchissement reconstruisait tout le sous-arbre, alors que seule la
   * fin du texte avait changé. C'est ce que l'utilisateur voyait clignoter.
   */
  test("aucun nœud n'est retiré quand la fin du texte s'allonge", async () => {
    const root = document.createElement("div")
    document.body.appendChild(root)
    const [text, setText] = createSignal("premier paragraphe")
    const dispose = render(() => <Markdown text={text()} />, root)

    // Le **premier** rafraîchissement part d'une valeur initiale vide, donc Solid remplace une fois le
    // nœud de texte (`parent.textContent = value`) : c'est invisible, et ce n'est pas le défaut.
    setText("premier paragraphe, qui continue")
    await new Promise((resolve) => setTimeout(resolve, 0))
    const paragraph = root.querySelector("p.md-p")
    expect(paragraph).not.toBeNull()

    const removed: Node[] = []
    const added: Node[] = []
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        removed.push(...record.removedNodes)
        added.push(...record.addedNodes)
      }
    })
    observer.observe(root, { childList: true, subtree: true, characterData: true })
    setText("premier paragraphe, qui continue encore un peu")
    await new Promise((resolve) => setTimeout(resolve, 0))
    observer.disconnect()

    // Le point du défaut : plus aucun **élément** n'est reconstruit à chaque flush. Solid remplace
    // encore le nœud de texte lui-même (`parent.textContent = value` quand la valeur de départ est
    // vide) : mêmes glyphes, même boîte, donc rien de visible — ce n'est pas le clignotement.
    const elements = (nodes: Node[]) => nodes.filter((node) => node.nodeType === 1)
    expect(elements(removed)).toEqual([])
    expect(elements(added)).toEqual([])
    expect(root.querySelector("p.md-p")).toBe(paragraph)
    expect(root.textContent).toContain("qui continue encore un peu")
    dispose()
  })

  test("un paragraphe à fragments garde son gras quand le texte grandit", async () => {
    const root = document.createElement("div")
    document.body.appendChild(root)
    const [text, setText] = createSignal("bonjour **monde**")
    const dispose = render(() => <Markdown text={text()} />, root)
    setText("bonjour **monde** et encore")
    await new Promise((resolve) => setTimeout(resolve, 0))
    const strong = root.querySelector("strong")
    expect(strong).not.toBeNull()
    setText("bonjour **monde** et encore bien plus")
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(root.querySelector("strong")).toBe(strong)
    expect(root.querySelector("strong")?.textContent).toBe("monde")
    expect(root.textContent).toContain("bien plus")
    dispose()
  })

  test("un paragraphe ajouté ne recrée pas le précédent", async () => {
    const root = document.createElement("div")
    document.body.appendChild(root)
    const [text, setText] = createSignal("premier")
    const dispose = render(() => <Markdown text={text()} />, root)
    const paragraph = root.querySelector("p.md-p")

    setText("premier\n\nsecond")
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(root.querySelectorAll("p.md-p").length).toBe(2)
    expect(root.querySelector("p.md-p")).toBe(paragraph)
    dispose()
  })
})

/**
 * Le bloc est **en lecture** : une barre porte la langue et la copie, et rien d'autre. Ces tests
 * tiennent les deux propriétés qui feraient défaut en silence — une étiquette inventée quand la
 * clôture ne déclare rien, et une copie qui rendrait le rendu au lieu du texte.
 */
describe("Bloc de code en lecture", () => {
  test("la langue est rendue dans la barre, en plus de l attribut data-lang", () => {
    const { root, dispose } = mount("```ts\nconst a = 1\n```")
    expect(root.querySelector(".md-code-block")).not.toBeNull()
    expect(root.querySelector(".md-code-lang")?.textContent).toBe("ts")
    dispose()
  })

  test("sans langue, aucune etiquette n est inventee", () => {
    const { root, dispose } = mount("```\nls -la\n```")
    expect(root.querySelector(".md-code-lang")).toBeNull()
    expect(root.querySelector(".md-code-block")).not.toBeNull()
    dispose()
  })

  test("le bouton de copie est nomme et c est un vrai bouton", () => {
    const { root, dispose } = mount("```ts\nconst a = 1\n```")
    const button = root.querySelector(".md-code-copy") as HTMLButtonElement
    expect(button).not.toBeNull()
    expect(button.tagName).toBe("BUTTON")
    expect(button.getAttribute("aria-label")).toBe("Copy code")
    // Hors formulaire par défaut : un `button` sans `type` soumettrait le formulaire parent.
    expect(button.getAttribute("type")).toBe("button")
    dispose()
  })

  test("la copie rend le texte EXACT du bloc, pas le rendu", async () => {
    const written: string[] = []
    Object.assign(navigator, {
      clipboard: {
        writeText: (value: string) => {
          written.push(value)
          return Promise.resolve()
        },
      },
    })
    const { root, dispose } = mount("```ts\nconst a = 1\n\nconst b = 2\n```")
    const button = root.querySelector(".md-code-copy") as HTMLButtonElement
    button.click()
    await Promise.resolve()
    await Promise.resolve()
    expect(written).toEqual(["const a = 1\n\nconst b = 2"])
    dispose()
  })

  test("le retour « Copied » apparait apres la copie", async () => {
    const written: string[] = []
    Object.assign(navigator, {
      clipboard: {
        writeText: (value: string) => {
          written.push(value)
          return Promise.resolve()
        },
      },
    })
    const { root, dispose } = mount("```ts\nx\n```")
    expect(root.querySelector(".md-code-note")).toBeNull()
    ;(root.querySelector(".md-code-copy") as HTMLButtonElement).click()
    await Promise.resolve()
    await Promise.resolve()
    expect(written.length).toBe(1)
    expect(root.querySelector(".md-code-note")?.getAttribute("role")).toBe("status")
    dispose()
  })
})
