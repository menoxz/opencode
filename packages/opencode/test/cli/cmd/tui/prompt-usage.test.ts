import { describe, expect, test } from "bun:test"
import { formatCost, sessionCostTree } from "../../../../src/cli/cmd/tui/component/prompt/usage"

const session = (id: string, cost: number, parentID?: string) => ({ id, cost, parentID })

describe("sessionCostTree", () => {
  test("a session with no children reports its own subtotal, unflagged", () => {
    const tree = sessionCostTree([session("root", 0.5)], "root")
    expect(tree).toEqual({ own: 0.5, total: 0.5, descendants: 0 })
  })

  // The reported gap: a delegated turn cost more than the line showed, because each sub-agent
  // runs in its own session and only the parent's own steps were summed.
  test("adds every descendant, not just the direct children", () => {
    const tree = sessionCostTree(
      [session("root", 1), session("child", 2, "root"), session("grandchild", 4, "child"), session("other", 8)],
      "root",
    )
    expect(tree.total).toBe(7)
    expect(tree.own).toBe(1)
    expect(tree.descendants).toBe(2)
  })

  test("counts a session shared by two parents once", () => {
    // Malformed data must not inflate the bill: the second link to the same id is skipped.
    const tree = sessionCostTree([session("root", 0), session("a", 1, "root"), session("a", 1, "root")], "root")
    expect(tree.total).toBe(1)
    expect(tree.descendants).toBe(1)
  })

  test("survives a parent cycle instead of looping forever", () => {
    const tree = sessionCostTree([session("root", 1, "child"), session("child", 2, "root")], "root")
    expect(tree.total).toBe(3)
  })

  test("an unknown session id is not an error, just empty", () => {
    expect(sessionCostTree([session("root", 1)], "missing")).toEqual({ own: 0, total: 0, descendants: 0 })
  })

  test("a child without a cost contributes nothing but still counts as spawned", () => {
    const tree = sessionCostTree([session("root", 1), { id: "child", parentID: "root" }], "root")
    expect(tree.total).toBe(1)
    expect(tree.descendants).toBe(1)
  })
})

describe("formatCost", () => {
  test("hides nothing rather than showing a fake zero", () => {
    expect(formatCost(0)).toBeUndefined()
    expect(formatCost(-1)).toBeUndefined()
    expect(formatCost(Number.NaN)).toBeUndefined()
  })

  test("marks an aggregated total as an estimate, leaves a single subtotal exact", () => {
    expect(formatCost(0.42)).toBe("$0.42")
    expect(formatCost(0.42, { approximate: true })).toBe("≈$0.42")
  })
})
