import { describe, expect, test } from "vitest"
import { baseName, MAX_PROJECTS, MAX_SESSIONS_PER_PROJECT, projectName, projectRail, sessionTime } from "./rail"
import type { ApiProject, ApiSession } from "../transport/rail"

/**
 * La projection du rail. Les cas sont ceux de la **machine réelle** (mesurés le 2026-11-03) : 27
 * projets, 100 sessions, des chemins Windows, un projet `global` dont le worktree est `/`, et des
 * sessions dont le `projectID` ne correspond à aucun projet listé.
 */
const session = (id: string, projectID: string | undefined, updated: number, extra: Partial<ApiSession> = {}): ApiSession => ({
  id,
  projectID,
  title: `titre ${id}`,
  time: { created: updated - 1, updated },
  ...extra,
})

const project = (id: string, worktree: string): ApiProject => ({ id, worktree })

describe("baseName", () => {
  test("dernier segment d'un chemin Windows", () => {
    expect(baseName("C:/jeanluc/opencode-fork")).toBe("opencode-fork")
    expect(baseName("C:\\jeanluc\\opencode-fork")).toBe("opencode-fork")
  })

  test("un séparateur final ne retourne pas le chemin entier", () => {
    expect(baseName("C:/jeanluc/opencode-fork/")).toBe("opencode-fork")
    expect(baseName("/home/jeanluc/")).toBe("jeanluc")
  })

  test("le worktree racine n'a pas de nom", () => {
    expect(baseName("/")).toBe("")
    expect(baseName("")).toBe("")
    expect(baseName(undefined)).toBe("")
  })
})

describe("projectName", () => {
  test("le dossier du projet gagne", () => {
    expect(projectName(project("a", "C:/jeanluc/opencode-fork"), [])).toBe("opencode-fork")
  })

  test("sans projet connu, le dossier d'une session sert de nom", () => {
    const sessions = [session("s1", "inconnu", 10, { directory: "C:/jeanluc/MCP-server" })]
    expect(projectName(undefined, sessions)).toBe("MCP-server")
  })

  test("le projet `global` n'affiche pas son worktree racine", () => {
    expect(projectName(project("global", "/"), [])).toBe("Unknown")
  })

  test("l'identifiant n'est qu'un dernier recours", () => {
    expect(projectName(project("abc123", ""), [])).toBe("abc123")
  })
})

describe("sessionTime", () => {
  test("updated, puis created, puis 0", () => {
    expect(sessionTime({ id: "a", time: { updated: 5, created: 1 } })).toBe(5)
    expect(sessionTime({ id: "a", time: { created: 1 } })).toBe(1)
    expect(sessionTime({ id: "a" })).toBe(0)
  })

  test("une valeur non finie ne produit pas NaN", () => {
    expect(sessionTime({ id: "a", time: { updated: Number.NaN } })).toBe(0)
  })
})

describe("projectRail", () => {
  const projects = [project("p1", "C:/jeanluc/opencode-fork"), project("p2", "C:/jeanluc/MCP-server")]

  test("regroupe par projet et nomme avec le dossier", () => {
    const out = projectRail([session("s1", "p1", 10), session("s2", "p2", 20)], projects)
    expect(out.map((entry) => entry.name)).toEqual(["MCP-server", "opencode-fork"])
  })

  test("les projets sont triés par activité la plus récente", () => {
    const out = projectRail([session("s1", "p1", 50), session("s2", "p2", 20)], projects)
    expect(out[0].name).toBe("opencode-fork")
  })

  test("les sessions sont triées de la plus récente à la plus ancienne", () => {
    const out = projectRail([session("vieux", "p1", 10), session("neuf", "p1", 90)], projects)
    expect(out[0].sessions.map((entry) => entry.id)).toEqual(["neuf", "vieux"])
  })

  test("un projet sans session n'apparaît pas", () => {
    const out = projectRail([session("s1", "p1", 10)], projects)
    expect(out.map((entry) => entry.id)).toEqual(["p1"])
  })

  test("une session sans projet est groupée par son dossier, pas perdue", () => {
    const out = projectRail([session("s1", undefined, 10, { directory: "C:/jeanluc/ailleurs" })], projects)
    expect(out).toHaveLength(1)
    expect(out[0].name).toBe("ailleurs")
  })

  test("un titre vide devient un libellé, jamais une ligne muette", () => {
    const out = projectRail([session("s1", "p1", 10, { title: "   " })], projects)
    expect(out[0].sessions[0].title).toBe("Untitled session")
  })

  test("le budget par projet est respecté", () => {
    const many = Array.from({ length: MAX_SESSIONS_PER_PROJECT + 5 }, (_, index) => session(`s${index}`, "p1", index))
    const out = projectRail(many, projects)
    expect(out[0].sessions).toHaveLength(MAX_SESSIONS_PER_PROJECT)
    // On garde les plus récentes, pas les premières de la liste.
    expect(out[0].sessions[0].id).toBe(`s${MAX_SESSIONS_PER_PROJECT + 4}`)
  })

  test("le budget de projets est respecté", () => {
    const many = Array.from({ length: MAX_PROJECTS + 3 }, (_, index) => session(`s${index}`, `p${index}`, index))
    expect(projectRail(many, []).length).toBe(MAX_PROJECTS)
  })
})
