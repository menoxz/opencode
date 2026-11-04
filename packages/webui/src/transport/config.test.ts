import { describe, expect, it } from "vitest"
import { parseModel } from "./config"

/**
 * Le découpage se fait au **premier** slash : `config.model` vaut
 * `commandcode/deepseek/deepseek-v4.1-flash` (relevé le 2026-11-04), et couper au dernier donnerait
 * `deepseek` comme fournisseur — un fournisseur qui existe, donc l'erreur passerait inaperçue jusqu'au
 * premier message.
 */
describe("parseModel", () => {
  it("découpe une chaîne au premier slash seulement", () => {
    expect(parseModel("commandcode/deepseek/deepseek-v4.1-flash")).toEqual({
      providerID: "commandcode",
      modelID: "deepseek/deepseek-v4.1-flash",
    })
  })

  it("accepte un identifiant sans slash imbriqué", () => {
    expect(parseModel("opencode-go/deepseek-v4.1-flash")).toEqual({
      providerID: "opencode-go",
      modelID: "deepseek-v4.1-flash",
    })
  })

  it("accepte la forme déjà décomposée", () => {
    expect(parseModel({ providerID: "opencode-go", modelID: "deepseek-v4.1-flash" })).toEqual({
      providerID: "opencode-go",
      modelID: "deepseek-v4.1-flash",
    })
  })

  it("refuse ce qui ne nomme pas un couple complet", () => {
    expect(parseModel(undefined)).toBeUndefined()
    expect(parseModel("")).toBeUndefined()
    expect(parseModel("commandcode/")).toBeUndefined()
    expect(parseModel("/deepseek-v4.1-flash")).toBeUndefined()
    expect(parseModel({ providerID: "opencode-go" })).toBeUndefined()
  })
})
