import { describe, expect, test } from "vitest"
import { agentCount, agentDuration, agentTitle, agentTree, directChildren, flattenAgents } from "./agents"
import type { AgentSession } from "./agents"

/**
 * L'arbre des sous-agents (demande du 2026-11-08 : « l'utilisateur ne peut pas voir le travail des
 * sous-agents »).
 *
 * Ces tests tiennent ce qui se voit : un enfant de la racine apparaît à la profondeur 1, un petit-enfant
 * sous son parent, l'ordre est celui de la délégation, et une session orpheline ou cyclique ne fait
 * jamais boucler le rendu.
 */

function session(over: Partial<AgentSession> & { id: string; parentID: string }): AgentSession {
  return { agent: "qa", title: "Task (@qa subagent)", created: 0, ...over }
}

describe("agentTree", () => {
  test("un enfant direct est à la racine de l'arbre", () => {
    const tree = agentTree("root", [session({ id: "a", parentID: "root", title: "Audit (@qa subagent)" })])
    expect(tree).toHaveLength(1)
    expect(tree[0].id).toBe("a")
    expect(tree[0].agent).toBe("qa")
    expect(tree[0].title).toBe("Audit")
    expect(tree[0].children).toEqual([])
  })

  test("un petit-enfant est sous son parent, pas à la racine", () => {
    const tree = agentTree("root", [
      session({ id: "a", parentID: "root" }),
      session({ id: "b", parentID: "a", agent: "explore" }),
    ])
    expect(tree).toHaveLength(1)
    expect(tree[0].children.map((node) => node.id)).toEqual(["b"])
    expect(tree[0].children[0].agent).toBe("explore")
  })

  test("l'ordre est celui de la délégation, pas celui de la réponse", () => {
    const tree = agentTree("root", [
      session({ id: "late", parentID: "root", created: 300 }),
      session({ id: "early", parentID: "root", created: 100 }),
      session({ id: "mid", parentID: "root", created: 200 }),
    ])
    expect(tree.map((node) => node.id)).toEqual(["early", "mid", "late"])
  })

  test("une session orpheline est ignorée, jamais rattachée d'office", () => {
    const tree = agentTree("root", [session({ id: "a", parentID: "someone-else" })])
    expect(tree).toEqual([])
  })

  test("un cycle ne fait pas boucler la construction", () => {
    const tree = agentTree("root", [
      session({ id: "a", parentID: "root" }),
      session({ id: "b", parentID: "a" }),
      // Malformé : b se déclare parent de a. La liste visitée coupe la récursion.
      session({ id: "a", parentID: "b" }),
    ])
    expect(tree[0].id).toBe("a")
    expect(tree[0].children[0].id).toBe("b")
    expect(tree[0].children[0].children).toEqual([])
  })

  test("l'agent manquant prend un libellé neutre, pas une chaîne vide", () => {
    const tree = agentTree("root", [{ id: "a", parentID: "root", title: "X" }])
    expect(tree[0].agent).toBe("agent")
  })
})

describe("agentCount", () => {
  test("compte tous les niveaux", () => {
    const tree = agentTree("root", [
      session({ id: "a", parentID: "root" }),
      session({ id: "b", parentID: "a" }),
      session({ id: "c", parentID: "root" }),
    ])
    expect(agentCount(tree)).toBe(3)
  })

  test("un arbre vide compte zéro", () => {
    expect(agentCount([])).toBe(0)
  })
})

describe("flattenAgents", () => {
  test("donne les parents avant les enfants, avec la profondeur", () => {
    const tree = agentTree("root", [
      session({ id: "a", parentID: "root" }),
      session({ id: "b", parentID: "a" }),
    ])
    const flat = flattenAgents(tree)
    expect(flat.map((node) => [node.id, node.depth])).toEqual([
      ["a", 0],
      ["b", 1],
    ])
  })
})

describe("agentTitle", () => {
  test("retire le suffixe technique du serveur", () => {
    expect(agentTitle("Verify restored data UI (@qa subagent)")).toBe("Verify restored data UI")
    expect(agentTitle("Audit (@web-explorer subagent)")).toBe("Audit")
  })

  test("garde un titre déjà propre, et ne fabrique rien pour un titre absent", () => {
    expect(agentTitle("Plain title")).toBe("Plain title")
    expect(agentTitle(undefined)).toBe("")
  })
})

describe("directChildren", () => {
  test("ne rend que les enfants du parent demandé", () => {
    const sessions = [
      session({ id: "a", parentID: "root" }),
      session({ id: "b", parentID: "other" }),
    ]
    expect(directChildren(sessions, "root").map((s) => s.id)).toEqual(["a"])
  })
})

describe("agentDuration", () => {
  test("se lit en secondes, puis en minutes", () => {
    expect(agentDuration(900)).toBe("900ms")
    expect(agentDuration(4_400)).toBe("4s")
    expect(agentDuration(80_000)).toBe("1m 20s")
    expect(agentDuration(120_000)).toBe("2m")
  })

  test("reste vide quand la durée est inconnue", () => {
    expect(agentDuration(undefined)).toBe("")
    expect(agentDuration(-1)).toBe("")
    expect(agentDuration(Number.NaN)).toBe("")
  })
})
