import { describe, expect, test } from "vitest"
import { applyMention, filterMentions, mentionState } from "./mention"

/**
 * La complétion `@` : ce qui ouvre la liste, ce qu'elle propose, et ce qu'elle écrit. Les trois cas
 * qui cassent une complétion mal écrite sont ici — l'adresse électronique, la mention fermée par une
 * espace, et le `@` en début de saisie.
 */

describe("mentionState", () => {
  test("un `@` en début de saisie ouvre la liste, avec une requête vide", () => {
    expect(mentionState("@")).toEqual({ query: "", start: 0 })
    expect(mentionState("lis @comp")).toEqual({ query: "comp", start: 4 })
  })

  test("une adresse électronique n'ouvre rien : le `@` n'est pas précédé d'une espace", () => {
    expect(mentionState("ecrire a mail@exemple.com")).toBeUndefined()
  })

  test("une mention déjà fermée par une espace n'ouvre plus la liste", () => {
    expect(mentionState("@src/index.ts maintenant")).toBeUndefined()
  })

  test("c'est le dernier `@` qui compte", () => {
    // "@a puis @b" : le second `@` est à l'index 8 (0='@', 1='a', 2=' ', 3..6='puis', 7=' ', 8='@').
    expect(mentionState("@a puis @b")).toEqual({ query: "b", start: 8 })
  })
})

describe("filterMentions", () => {
  const entries = [
    { name: "composer.tsx", path: "src/screens/thread/parts/composer.tsx" },
    { name: "thread.ts", path: "src/domain/thread.ts" },
    { name: "readme.md", path: "README.md" },
  ]

  test("le préfixe du nom passe avant la sous-chaîne, qui passe avant le chemin", () => {
    expect(filterMentions(entries, "th").map((entry) => entry.name)).toEqual(["thread.ts", "composer.tsx"])
    expect(filterMentions(entries, "composer").map((entry) => entry.name)).toEqual(["composer.tsx"])
    // « screens » n'existe dans aucun nom : seule la correspondance de chemin reste, et elle arrive après.
    expect(filterMentions(entries, "screens").map((entry) => entry.name)).toEqual(["composer.tsx"])
    // « read » est un préfixe de `readme.md`, une sous-chaîne de `thread.ts` (« th-read »), et présent
    // dans le chemin de `composer.tsx` : les trois rangs sont donc ceux attendus, dans cet ordre.
    expect(filterMentions(entries, "read").map((entry) => entry.name)).toEqual(["readme.md", "thread.ts", "composer.tsx"])
  })

  test("une requête vide propose tout, dans un ordre stable", () => {
    expect(filterMentions(entries, "").map((entry) => entry.name)).toEqual(["composer.tsx", "readme.md", "thread.ts"])
  })

  test("le nombre de propositions est borné", () => {
    expect(filterMentions(entries, "", 2)).toHaveLength(2)
  })
})

describe("applyMention", () => {
  test("remplace la mention en cours et laisse une espace pour continuer", () => {
    // `mentionState` ne trouve rien quand la mention est suivie d'une espace : on passe l'état
    // explicitement, qui est exactement ce que le composeur avait capturé au moment du `@`.
    const text = "lis @comp et dis-moi"
    expect(applyMention(text, { query: "comp", start: 4 }, "src/composer.tsx")).toBe("lis src/composer.tsx et dis-moi")
  })

  test("une mention en fin de saisie n'ajoute pas de texte après", () => {
    const text = "lis @th"
    expect(applyMention(text, mentionState(text)!, "src/thread.ts")).toBe("lis src/thread.ts ")
  })

  test("le texte qui suit immédiatement la mention n'est pas collé au chemin", () => {
    const text = "@th," // une ponctuation n'est pas une espace : la complétion est fermée, rien à remplacer
    expect(mentionState(text)).toEqual({ query: "th,", start: 0 })
    expect(applyMention(text, { query: "th", start: 0 }, "a/b.ts")).toBe("a/b.ts ,")
  })
})
