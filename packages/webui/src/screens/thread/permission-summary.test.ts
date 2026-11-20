import { describe, expect, test } from "vitest"
import type { PermissionRequest } from "../../domain/stream"
import { permissionSummary } from "./permission-summary"

/**
 * La phrase d'intention (`AC-9`a). Ce qui est vérifié ici n'est pas la tournure mais la **substitution** :
 * le nom d'outil et le JSON des arguments ne doivent jamais tenir lieu de question.
 */

function request(permission: string, patterns: string[]): PermissionRequest {
  return { id: "p1", sessionID: "ses_test", permission, patterns, always: [] }
}

describe("permissionSummary", () => {
  test("une commande nomme l'action et son objet, jamais le nom d'outil", () => {
    const phrase = permissionSummary(request("bash", ["npm test"]))

    expect(phrase).toBe("Run a command: npm test")
    expect(phrase).not.toBe("bash")
    expect(phrase).not.toContain("bash")
  })

  test("une édition nomme le fichier, pas le JSON des arguments", () => {
    const phrase = permissionSummary(request("edit", ["src/app.ts"]))

    expect(phrase).toContain("Edit a file")
    expect(phrase).toContain("src/app.ts")
    expect(phrase).not.toContain("{")
    expect(phrase).not.toContain('"')
    expect(phrase).not.toBe("edit")
  })

  test("sans motif, la phrase reste celle du domaine", () => {
    const phrase = permissionSummary(request("bash", []))

    expect(phrase).toBe("Run a command")
    expect(phrase).not.toBe("bash")
  })

  test("plusieurs motifs : le premier est cité, le reste est compté", () => {
    expect(permissionSummary(request("bash", ["npm test", "npm run build"]))).toBe(
      "Run a command: npm test and 1 more",
    )
  })

  test("au-delà de six motifs, le compte reste exact", () => {
    const patterns = ["a", "b", "c", "d", "e", "f", "g"]
    expect(permissionSummary(request("bash", patterns))).toContain("and 6 more")
  })

  test("un motif vide ne fabrique pas d'objet", () => {
    expect(permissionSummary(request("bash", ["   "]))).toBe("Run a command")
  })

  test("un domaine inconnu garde une phrase, il ne retombe pas sur le nom technique", () => {
    const phrase = permissionSummary(request("mystery_tool", []))
    expect(phrase).toBe("Permission required")
    expect(phrase).not.toContain("mystery_tool")
  })
})
