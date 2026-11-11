import { describe, expect, test } from "vitest"
import {
  baseName,
  MAX_PROJECTS,
  projectName,
  projectPath,
  projectRail,
  reuseProjects,
  sameIds,
  sessionTime,
} from "./rail"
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

describe("projectPath", () => {
  test("le worktree du projet", () => {
    expect(projectPath(project("a", "C:/jeanluc/opencode-fork"), [])).toBe("C:/jeanluc/opencode-fork")
  })

  test("le worktree racine ne compte pas : il ne désigne aucun dossier de travail", () => {
    const sessions = [session("s1", "global", 10, { directory: "C:\\jeanluc" })]
    expect(projectPath(project("global", "/"), sessions)).toBe("C:\\jeanluc")
  })

  test("sans projet connu, le dossier d'une session", () => {
    expect(projectPath(undefined, [session("s1", "x", 1, { directory: "C:/jeanluc/x" })])).toBe("C:/jeanluc/x")
  })

  test("aucun dossier connable : chaîne vide, jamais un chemin inventé", () => {
    expect(projectPath(undefined, [])).toBe("")
  })
})

describe("projectRail", () => {
  const projects = [project("p1", "C:/jeanluc/opencode-fork"), project("p2", "C:/jeanluc/MCP-server")]

  test("marque les sessions occupées, et seulement celles-là", () => {
    const out = projectRail([session("s1", "p1", 10), session("s2", "p1", 20)], projects, new Set(["s2"]))
    expect(out[0].sessions.map((entry) => [entry.id, entry.busy])).toEqual([
      ["s2", true],
      ["s1", false],
    ])
  })

  test("sans statut connu, aucune session n'est marquée occupée", () => {
    const out = projectRail([session("s1", "p1", 10)], projects)
    expect(out[0].sessions[0].busy).toBe(false)
  })

  test("chaque dossier porte son chemin", () => {
    const out = projectRail([session("s1", "p1", 10, { directory: "C:/jeanluc/opencode-fork" })], projects)
    expect(out[0].path).toBe("C:/jeanluc/opencode-fork")
  })

  test("les dossiers sont triés par activité la plus récente", () => {
    const out = projectRail(
      [
        session("s1", "p1", 50, { directory: "C:/jeanluc/opencode-fork" }),
        session("s2", "p1", 20, { directory: "C:/jeanluc/MCP-server" }),
      ],
      projects,
    )
    expect(out[0].name).toBe("opencode-fork")
  })

  /**
   * Le défaut mesuré le 2026-11-03 : 189 sessions, **un seul `projectID`**, quatre dossiers. Grouper
   * par projet repliait tout en une ligne, et la sidebar ne montrait plus qu'un espace de travail.
   */
  test("un même projet, deux dossiers, deux lignes", () => {
    const out = projectRail(
      [
        session("s1", "meme-projet", 20, { directory: "C:\\jeanluc" }),
        session("s2", "meme-projet", 10, { directory: "C:\\jeanluc\\opencode-fork" }),
      ],
      [],
    )
    expect(out.map((entry) => entry.name).sort()).toEqual(["jeanluc", "opencode-fork"])
  })

  test("les sessions sont triées de la plus récente à la plus ancienne", () => {
    const out = projectRail([session("vieux", "p1", 10), session("neuf", "p1", 90)], projects)
    expect(out[0].sessions.map((entry) => entry.id)).toEqual(["neuf", "vieux"])
  })

  /**
   * Défaut mesuré le 2026-11-10 sur le rail réel : supprimer la session la plus récente d'un dossier le
   * faisait **descendre en fin de liste**, alors que le serveur n'avait rendu qu'un `DELETE`. La place
   * d'un dossier révélé par ses sessions venait de la première session rencontrée pour lui, donc de
   * l'ordre — variable — du tableau reçu. L'ordre est désormais indépendant de cette entrée.
   */
  test("supprimer une session ne déplace pas son dossier", () => {
    const a1 = session("a1", "p1", 90, { directory: "C:/jeanluc/aa" })
    const b1 = session("b1", "p1", 80, { directory: "C:/jeanluc/bb" })
    const a2 = session("a2", "p1", 50, { directory: "C:/jeanluc/aa" })

    const avant = projectRail([a1, b1, a2], []).map((entry) => entry.id)
    // `a1` supprimée : le dossier `aa` survit par `a2`, servie après `bb`.
    const apres = projectRail([b1, a2], []).map((entry) => entry.id)

    expect(apres).toEqual(avant)
    expect(avant).toEqual(["c:/jeanluc/aa", "c:/jeanluc/bb"])
  })

  test("l'ordre des dossiers de sessions ne dépend pas de l'ordre reçu", () => {
    const a = session("a", "p1", 10, { directory: "C:/jeanluc/aa" })
    const b = session("b", "p1", 20, { directory: "C:/jeanluc/bb" })
    expect(projectRail([a, b], []).map((entry) => entry.id)).toEqual(projectRail([b, a], []).map((entry) => entry.id))
  })

  test("un dossier sans session n'apparaît pas, même récent", () => {
    const out = projectRail(
      [],
      [{ id: "p1", worktree: "C:/jeanluc/opencode-fork", time: { updated: Date.now() - 86_400_000 } }],
      new Set(),
      [],
    )
    expect(out).toHaveLength(0)
  })

  test("un dossier ajouté à la main apparaît même sans session", () => {
    const out = projectRail([], [], new Set(), ["C:/jeanluc/neuf"])
    expect(out.map((entry) => entry.name)).toEqual(["neuf"])
    expect(out[0].sessions).toEqual([])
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

  test("aucune session n'est retirée d'un dossier : le dépliage doit montrer son histoire entière", () => {
    const many = Array.from({ length: 120 }, (_, index) => session(`s${index}`, "p1", index))
    const out = projectRail(many, projects)
    expect(out[0].sessions).toHaveLength(120)
    // On garde les plus récentes en tête, pas les premières de la liste.
    expect(out[0].sessions[0].id).toBe("s119")
  })

  test("le budget de projets est respecté", () => {
    const many = Array.from({ length: MAX_PROJECTS + 3 }, (_, index) => session(`s${index}`, `p${index}`, index))
    expect(projectRail(many, []).length).toBe(MAX_PROJECTS)
  })
})

/**
 * Le partage de structure (correctif du 2026-11-11).
 *
 * Deux projections successives qui portent la **même** information doivent rendre les mêmes objets :
 * `<For>` compare par identité, donc sans ça n'importe quel recompute recréait tous les blocs du rail.
 * C'est exactement ce qui clignotait : le sondage `/session/status` (toutes les 4 s) suffisait à
 * refaire la projection alors qu'aucune ligne n'avait changé — mesuré dans la page réelle à 28 nœuds
 * retirés puis réinsérés dans `.rail-body` à chaque sondage.
 */
describe("reuseProjects", () => {
  const projects = [project("p1", "C:/jeanluc/opencode-fork")]

  test("deux projections identiques rendent le tableau et les objets reçus", () => {
    const first = projectRail([session("s1", "p1", 10), session("s2", "p1", 20)], projects, new Set(["s2"]))
    const second = projectRail([session("s1", "p1", 10), session("s2", "p1", 20)], projects, new Set(["s2"]))
    const out = reuseProjects(first, second)
    expect(out).toBe(first)
    expect(out[0]).toBe(first[0])
    expect(out[0].sessions[0]).toBe(first[0].sessions[0])
  })

  test("un statut qui change ne recrée que la session concernée", () => {
    const first = projectRail(
      [session("s1", "p1", 10), session("s2", "p1", 20), session("s3", "p1", 30)],
      projects,
      new Set(["s3"]),
    )
    const second = projectRail(
      [session("s1", "p1", 10), session("s2", "p1", 20), session("s3", "p1", 30)],
      projects,
      new Set(["s3", "s1"]),
    )
    const out = reuseProjects(first, second)
    expect(out).not.toBe(first)
    // Ordre : s3 (30), s2 (20), s1 (10). Seule s1 change de statut ; s3 et s2 gardent leur objet.
    expect(out[0].sessions[2].busy).toBe(true)
    expect(out[0].sessions[0]).toBe(first[0].sessions[0])
    expect(out[0].sessions[1]).toBe(first[0].sessions[1])
  })

  test("un titre renommé ne touche pas les autres lignes", () => {
    const first = projectRail([session("s1", "p1", 10), session("s2", "p1", 20)], projects)
    const second = projectRail([session("s1", "p1", 10, { title: "neuf" }), session("s2", "p1", 20)], projects)
    const out = reuseProjects(first, second)
    expect(out[0].sessions[1].title).toBe("neuf")
    expect(out[0].sessions[0]).toBe(first[0].sessions[0])
  })

  test("un dossier ajouté ne recrée pas les dossiers déjà présents", () => {
    const first = projectRail([session("s1", "p1", 10)], projects)
    const second = projectRail([session("s1", "p1", 10), session("s2", "p2", 20)], projects)
    const out = reuseProjects(first, second)
    expect(out.length).toBe(2)
    expect(out[0]).toBe(first[0])
  })
})

/**
 * L'égalité d'ensembles qui rend le sondage muet : sans elle, `/session/status` rendant un `Set` neuf à
 * chaque appel, le mémo du statut changeait de valeur toutes les 4 s sans qu'aucun identifiant ait bougé.
 */
describe("sameIds", () => {
  test("deux ensembles de même contenu sont égaux", () => {
    expect(sameIds(new Set(["a", "b"]), new Set(["b", "a"]))).toBe(true)
  })

  test("un identifiant de plus les distingue", () => {
    expect(sameIds(new Set(["a"]), new Set(["a", "b"]))).toBe(false)
  })

  test("deux ensembles vides sont égaux", () => {
    expect(sameIds(new Set(), new Set())).toBe(true)
  })
})
