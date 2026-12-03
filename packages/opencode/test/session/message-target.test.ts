import { describe, expect, test } from "bun:test"
import { resolveMessageTarget } from "../../src/session/message-target"

const group = { id: "grp_1", owner: "ses_root", members: ["ses_root", "ses_a", "ses_b"] }

describe("resolveMessageTarget", () => {
  test("parent sans parent est refuse (le mot-cle n'est pas un destinataire)", () => {
    expect(resolveMessageTarget({ source: "ses_root", target: "parent", children: [], groups: [] })).toBeUndefined()
  })

  test("parent existe : resolu vers la session parente", () => {
    expect(
      resolveMessageTarget({ source: "ses_a", target: "parent", parentID: "ses_root", children: [], groups: [] }),
    ).toEqual({ receivers: ["ses_root"] })
  })

  test("children sans enfant est refuse", () => {
    expect(resolveMessageTarget({ source: "ses_root", target: "children", children: [], groups: [] })).toBeUndefined()
  })

  test("children adresse tous les enfants directs", () => {
    expect(
      resolveMessageTarget({ source: "ses_root", target: "children", children: ["ses_a", "ses_b"], groups: [] }),
    ).toEqual({ receivers: ["ses_a", "ses_b"] })
  })

  test("groupe : tous les membres sauf l'emetteur, groupe nomme dans la resolution", () => {
    expect(
      resolveMessageTarget({ source: "ses_root", target: "grp_1", children: [], groups: [group] }),
    ).toEqual({ receivers: ["ses_a", "ses_b"], group: "grp_1" })
  })

  test("groupe inconnu ou dont on n'est pas membre : refuse", () => {
    expect(resolveMessageTarget({ source: "ses_x", target: "grp_1", children: [], groups: [group] })).toBeUndefined()
    expect(resolveMessageTarget({ source: "ses_root", target: "grp_404", children: [], groups: [group] })).toBeUndefined()
  })

  test("groupe sans autre membre : refuse", () => {
    expect(
      resolveMessageTarget({
        source: "ses_root",
        target: "grp_solo",
        children: [],
        groups: [{ id: "grp_solo", owner: "ses_root", members: ["ses_root"] }],
      }),
    ).toBeUndefined()
  })

  test("un identifiant direct n'est accepte que s'il est dans l'arbre ou co-membre", () => {
    expect(
      resolveMessageTarget({ source: "ses_root", target: "ses_a", children: ["ses_a"], groups: [] }),
    ).toEqual({ receivers: ["ses_a"] })
    // Un identifiant arbitraire, existant ou non, n'est pas une destination.
    expect(resolveMessageTarget({ source: "ses_root", target: "ses_unknown", children: ["ses_a"], groups: [] })).toBeUndefined()
    // Co-membre d'un groupe partage.
    expect(
      resolveMessageTarget({ source: "ses_a", target: "ses_b", children: [], groups: [group] }),
    ).toEqual({ receivers: ["ses_b"] })
  })

  test("s'ecrire a soi-meme est refuse", () => {
    expect(resolveMessageTarget({ source: "ses_a", target: "ses_a", children: [], groups: [group] })).toBeUndefined()
  })
})
