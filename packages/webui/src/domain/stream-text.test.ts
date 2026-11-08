import { describe, expect, test } from "vitest"
import { splitStable } from "./stream-text"

/**
 * La découpe qui rend le Markdown d'un stream linéaire au lieu de quadratique.
 *
 * Ce qui est verrouillé ici n'est pas un style : c'est la **stabilité du préfixe**. Si `stable` change
 * à chaque token, le mémo en aval re-parse tout le texte et la découpe ne sert à rien. Si elle coupe
 * dans un bloc de code, les deux moitiés sont rendues fausses.
 */
describe("splitStable", () => {
  test("coupe à la derniere ligne vide", () => {
    expect(splitStable("Premier.\n\nSecond en cours")).toEqual({
      stable: "Premier.",
      tail: "Second en cours",
    })
  })

  test("le prefixe ne bouge plus quand la queue grandit", () => {
    // La propriété qui compte : deux textes successifs d'un même stream donnent le même `stable`.
    const a = splitStable("Un paragraphe.\n\nDeuxième en cou")
    const b = splitStable("Un paragraphe.\n\nDeuxième en cours de frappe")
    expect(a.stable).toBe(b.stable)
    expect(a.stable).toBe("Un paragraphe.")
  })

  test("sans ligne vide, tout est queue", () => {
    expect(splitStable("Une seule ligne qui pousse")).toEqual({ stable: "", tail: "Une seule ligne qui pousse" })
  })

  test("un texte vide ne coupe rien", () => {
    expect(splitStable("")).toEqual({ stable: "", tail: "" })
  })

  test("un bloc de code ferme passe dans le prefixe, jamais coupe", () => {
    const text = "Avant.\n\n```ts\nconst a = 1\n\nconst b = 2\n```\n\nAprès en cours"
    const cut = splitStable(text)
    // La ligne vide **dans** le bloc n'est pas une frontière : couper là produirait deux blocs dont
    // aucun n'est fermé. La coupure tombe donc après la clôture.
    expect(cut.stable).toBe("Avant.\n\n```ts\nconst a = 1\n\nconst b = 2\n```")
    expect(cut.tail).toBe("Après en cours")
  })

  test("un bloc encore ouvert ne fournit aucune frontiere", () => {
    // Le seul `\n\n` est à l'intérieur du bloc : rien n'est publiable, tout est queue.
    expect(splitStable("```ts\nconst a\n\nconst b")).toEqual({
      stable: "",
      tail: "```ts\nconst a\n\nconst b",
    })
  })

  test("on coupe avant un bloc ouvert, jamais dedans", () => {
    const cut = splitStable("Intro.\n\n```ts\nconst a = 1\n\nconst b")
    expect(cut.stable).toBe("Intro.")
    expect(cut.tail.startsWith("```ts")).toBe(true)
  })

  test("un bloc de code ferme reste publiable", () => {
    const text = "Intro.\n\n```ts\nconst a = 1\n```\n\nSuite"
    const cut = splitStable(text)
    expect(cut.stable).toBe("Intro.\n\n```ts\nconst a = 1\n```")
    expect(cut.tail).toBe("Suite")
  })

  test("stable plus tail reconstitue le texte, hors separateur", () => {
    const text = "A.\n\nB.\n\nC"
    const cut = splitStable(text)
    expect(`${cut.stable}\n\n${cut.tail}`).toBe(text)
  })
})
