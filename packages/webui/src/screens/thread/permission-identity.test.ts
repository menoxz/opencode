import { describe, expect, test } from "vitest"
import {
  isKnownPermission,
  permissionIcon,
  permissionLabel,
  permissionScope,
} from "./permission-identity"

/**
 * L'identité d'une demande de permission se vérifie sans DOM : c'est le point du module. Les domaines
 * testés sont ceux **mesurés** dans `packages/opencode/src` le 2026-11-07, pas une liste inventée.
 */
describe("permissionLabel", () => {
  test("le nom technique ne tient plus lieu de question", () => {
    expect(permissionLabel("bash")).toBe("Run a command")
    expect(permissionLabel("edit")).toBe("Edit a file")
    expect(permissionLabel("external_directory")).toBe("Reach outside the workspace")
  })

  test("la casse n a pas d importance", () => {
    expect(permissionLabel("BASH")).toBe("Run a command")
  })

  test("un domaine inconnu garde une question, pas un vide", () => {
    expect(permissionLabel("un_domaine_invente")).toBe("Permission required")
    expect(isKnownPermission("un_domaine_invente")).toBe(false)
    expect(isKnownPermission("bash")).toBe(true)
  })

  test("le joker n est pas un domaine connu", () => {
    // `*` existe cote serveur comme regle, pas comme demande a afficher.
    expect(permissionLabel("*")).toBe("Permission required")
  })
})

describe("permissionIcon", () => {
  test("chaque domaine a sa famille, l inconnu a son icone", () => {
    expect(permissionIcon("bash")).toBe("terminal")
    expect(permissionIcon("read")).toBe("search")
    expect(permissionIcon("edit")).toBe("pencil")
    expect(permissionIcon("task")).toBe("bot")
    expect(permissionIcon("external_directory")).toBe("folder")
    expect(permissionIcon("inconnu")).toBe("shield")
  })
})

describe("permissionScope", () => {
  test("l unite appartient au domaine", () => {
    expect(permissionScope("bash", 1)).toBe("1 command")
    expect(permissionScope("bash", 3)).toBe("3 commands")
    expect(permissionScope("edit", 1)).toBe("1 path")
    expect(permissionScope("edit", 2)).toBe("2 paths")
    expect(permissionScope("external_directory", 2)).toBe("2 directories")
  })

  test("le pluriel irregulier ne prend pas de s", () => {
    expect(permissionScope("read", 3)).toBe("3 paths")
  })

  test("zero motif se dit, il ne s affiche pas comme un refus", () => {
    // « 0 paths » se lirait comme une permission vide ; la realite est « sans portee nommee ».
    expect(permissionScope("bash", 0)).toBe("no scope given")
  })
})
