import { describe, expect, test } from "bun:test"
import { patchNeedsInstanceRebuild } from "../../src/config/config"

/**
 * `PATCH /config` used to dispose the instance on every change. Disposal tears down the instance
 * scope, so the runs in flight are interrupted and their transcripts end with
 * `MessageAbortedError: Aborted` (measured 2026-11-21 on ses_e064df5beffeeOQaGae7g6qPFe: the QA
 * subagent saved a `bash` permission and killed itself and its parent). Only the keys whose owner
 * holds live resources may still cost the instance.
 */
describe("config.patchNeedsInstanceRebuild", () => {
  test("a permission patch applies in place", () => {
    expect(patchNeedsInstanceRebuild({ permission: { bash: "ask" } })).toBe(false)
  })

  test("a model or agent patch applies in place", () => {
    expect(patchNeedsInstanceRebuild({ model: "opencode-go/deepseek-v4.1-flash" })).toBe(false)
    expect(patchNeedsInstanceRebuild({ agent: { qa: { steps: 50 } } })).toBe(false)
  })

  test("$schema alone never rebuilds", () => {
    expect(patchNeedsInstanceRebuild({ $schema: "https://opencode.ai/config.json" })).toBe(false)
    expect(patchNeedsInstanceRebuild({})).toBe(false)
  })

  test("mcp and plugin still rebuild the instance", () => {
    expect(patchNeedsInstanceRebuild({ mcp: {} })).toBe(true)
    expect(patchNeedsInstanceRebuild({ permission: { bash: "ask" }, plugin: [] })).toBe(true)
  })

  test("a non-object patch is treated as a rebuild", () => {
    expect(patchNeedsInstanceRebuild(undefined)).toBe(true)
    expect(patchNeedsInstanceRebuild("permission")).toBe(true)
    expect(patchNeedsInstanceRebuild([{ permission: {} }])).toBe(true)
  })
})
