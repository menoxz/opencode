import { describe, expect, test } from "vitest"
import { inline, markdown } from "./markdown"

/**
 * Le découpage Markdown, testé sur ce qu'un agent écrit réellement dans une demande : un titre, une
 * liste de contraintes, un bloc de commande, du code en ligne. Deux exigences portent des tests à elles
 * seules — le HTML ne devient **jamais** une balise, et ce qui n'est pas reconnu reste du texte lisible.
 */
describe("inline", () => {
  test("code, gras, italique et lien", () => {
    expect(inline("un `code` et du **gras** puis de l'*italique* et [lien](https://x.dev)")).toEqual([
      { kind: "text", text: "un " },
      { kind: "code", text: "code" },
      { kind: "text", text: " et du " },
      { kind: "strong", text: "gras" },
      { kind: "text", text: " puis de l'" },
      { kind: "em", text: "italique" },
      { kind: "text", text: " et " },
      { kind: "link", text: "lien", href: "https://x.dev" },
    ])
  })

  test("le code l'emporte : rien n'est interprété entre deux accents graves", () => {
    expect(inline("`a **b** c`")).toEqual([{ kind: "code", text: "a **b** c" }])
  })

  test("un accent grave non fermé reste du texte", () => {
    expect(inline("un `orphelin")).toEqual([{ kind: "text", text: "un `orphelin" }])
  })

  test("le HTML reste du texte", () => {
    expect(inline("<script>alert(1)</script>")).toEqual([{ kind: "text", text: "<script>alert(1)</script>" }])
  })
})

describe("markdown", () => {
  test("titre, paragraphe, liste, bloc de code", () => {
    const blocks = markdown(
      ["# Cible", "", "Une phrase.", "", "- un", "- deux", "", "```sh", "bun test", "```"].join("\n"),
    )
    expect(blocks.map((block) => block.kind)).toEqual(["heading", "paragraph", "list", "code"])
    expect(blocks[0]).toEqual({ kind: "heading", level: 1, spans: [{ kind: "text", text: "Cible" }] })
    expect(blocks[2]).toEqual({
      kind: "list",
      ordered: false,
      items: [[{ kind: "text", text: "un" }], [{ kind: "text", text: "deux" }]],
    })
    expect(blocks[3]).toEqual({ kind: "code", lang: "sh", text: "bun test" })
  })

  test("liste numérotée", () => {
    const blocks = markdown("1. premier\n2. second")
    expect(blocks[0]).toEqual({
      kind: "list",
      ordered: true,
      items: [[{ kind: "text", text: "premier" }], [{ kind: "text", text: "second" }]],
    })
  })

  test("citation et filet", () => {
    const blocks = markdown("> une remarque\n\n---")
    expect(blocks.map((block) => block.kind)).toEqual(["quote", "rule"])
    const quote = blocks[0]
    expect(quote.kind === "quote" && quote.blocks[0]).toEqual({
      kind: "paragraph",
      spans: [{ kind: "text", text: "une remarque" }],
    })
  })

  test("un bloc de code n'est pas un paragraphe, même avec des dièses dedans", () => {
    const blocks = markdown("```\n# pas un titre\n```")
    expect(blocks).toEqual([{ kind: "code", lang: "", text: "# pas un titre" }])
  })

  test("une pièce jointe citée devient un jeton, jamais un lien", () => {
    // Le nom peut contenir `](` : sans test préalable du double crochet, `[[a](b.png]]` produirait un
    // lien d'apparence valide vers une URL qui n'existe pas.
    expect(markdown("regarde [[photo.png]] et [[a](b.png]]")[0]).toEqual({
      kind: "paragraph",
      spans: [
        { kind: "text", text: "regarde " },
        { kind: "attach", name: "photo.png" },
        { kind: "text", text: " et " },
        { kind: "attach", name: "a](b.png" },
      ],
    })
  })

  test("un crochet non fermé reste du texte", () => {
    expect(markdown("oublie [[photo.png")[0]).toEqual({
      kind: "paragraph",
      spans: [{ kind: "text", text: "oublie [[photo.png" }],
    })
  })

  test("une entrée vide ne produit aucun bloc", () => {
    expect(markdown("")).toEqual([])
    expect(markdown("\n\n  \n")).toEqual([])
  })
})
