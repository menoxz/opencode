import { describe, expect, test } from "vitest"
import type { ProviderListing } from "../../transport/providers"
import { DEFAULT_VARIANT, fitVariant, variantLabel, variantRequest, variantsOf } from "./variants"

/**
 * Les variantes de raisonnement, réduites à trois décisions testables : quelles options offrir pour un
 * modèle, laquelle retenir quand le modèle change, et ce qui part réellement dans la requête.
 *
 * Demande du 2026-11-11 : le sélecteur doit être disponible à tout moment. La règle qui rend ça sûr est
 * `fitVariant` — changer de modèle ne doit pas laisser une variante que le nouveau modèle n'accepte pas,
 * sinon le serveur refuse le tour.
 */

const listing: ProviderListing = {
  fallback: {},
  providers: [
    {
      id: "command-code",
      name: "Command Code GOAT",
      models: [
        { providerID: "command-code", id: "deepseek-v4.1-flash", name: "DeepSeek V4.1 Flash", variants: ["low", "high", "max"] },
        { providerID: "command-code", id: "plain", name: "Plain", variants: [] },
      ],
    },
  ],
}

describe("variantsOf", () => {
  test("rend les variantes du modèle, `default` en tête", () => {
    expect(variantsOf(listing, { providerID: "command-code", modelID: "deepseek-v4.1-flash" })).toEqual([
      DEFAULT_VARIANT,
      "low",
      "high",
      "max",
    ])
  })

  test("rend une liste vide quand le modèle n'en déclare aucune", () => {
    expect(variantsOf(listing, { providerID: "command-code", modelID: "plain" })).toEqual([])
  })

  test("rend une liste vide sans modèle ou sans liste de fournisseurs", () => {
    expect(variantsOf(listing, undefined)).toEqual([])
    expect(variantsOf(undefined, { providerID: "command-code", modelID: "plain" })).toEqual([])
  })
})

describe("fitVariant", () => {
  test("garde la variante quand le modèle l'accepte", () => {
    expect(fitVariant("high", [DEFAULT_VARIANT, "low", "high"])).toBe("high")
  })

  test("retombe sur `default` quand le modèle ne l'accepte pas", () => {
    expect(fitVariant("max", [DEFAULT_VARIANT, "low"])).toBe(DEFAULT_VARIANT)
  })

  test("retombe sur `default` quand le modèle n'offre aucune variante", () => {
    expect(fitVariant("high", [])).toBe(DEFAULT_VARIANT)
  })
})

describe("variantRequest", () => {
  test("n'envoie rien pour `default`", () => {
    expect(variantRequest(DEFAULT_VARIANT)).toBeUndefined()
  })

  test("envoie la variante choisie", () => {
    expect(variantRequest("max")).toBe("max")
  })
})

describe("variantLabel", () => {
  test("nomme `default` « Analysis » au lieu de « défaut »", () => {
    expect(variantLabel(DEFAULT_VARIANT)).toBe("Analysis")
    expect(variantLabel("high")).toBe("high")
  })

  test("aucun libellé de variante ne contient « Reasoning » (QA-3)", () => {
    // `reasoning` est du vocabulaire de harnais (`AC-8`) : il ne doit atteindre aucune pastille.
    const jargon = /\breasoning\b/i
    const labels = [DEFAULT_VARIANT, "low", "high", "max"].map(variantLabel)
    expect(labels).toEqual(["Analysis", "low", "high", "max"])
    for (const label of labels) expect(label).not.toMatch(jargon)
    // Contrôle négatif : le scan mord là où il doit mordre, et pas sur le libellé retenu.
    expect(jargon.test("Reasoning effort")).toBe(true)
    expect(jargon.test(variantLabel(DEFAULT_VARIANT))).toBe(false)
  })
})
