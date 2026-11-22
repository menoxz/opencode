import { describe, expect, test } from "bun:test"
import {
  MAX_PIPELINE_STEPS,
  applyStepRefs,
  pipelineCycle,
  pipelineWaves,
  renderPipeline,
  validatePipelineSteps,
  waveRunsTogether,
  type PipelineStep,
  type PipelineStepResult,
} from "../../src/tool/task-pipeline"

const step = (id: string, after?: string[], access?: "read" | "write"): PipelineStep => ({
  id,
  subagent_type: "general",
  prompt: `do ${id}`,
  ...(after ? { after } : {}),
  ...(access ? { access } : {}),
})

const result = (overrides: Partial<PipelineStepResult> & { id: string }): PipelineStepResult => ({
  agent: "general",
  state: "completed",
  output: `<task id="ses_${overrides.id}" state="completed"><task_result>${overrides.id} done</task_result></task>`,
  ...overrides,
})

describe("task pipeline validation", () => {
  test("accepts a chain and an independent fan-out", () => {
    expect(validatePipelineSteps([step("a"), step("b", ["a"]), step("c", ["b"])])).toEqual([])
    expect(validatePipelineSteps([step("a"), step("b")])).toEqual([])
  })

  test("rejects an empty pipeline", () => {
    expect(validatePipelineSteps([])).toEqual(["a pipeline needs at least one step"])
  })

  test("rejects duplicate, unknown, self and cyclic dependencies", () => {
    expect(validatePipelineSteps([step("a"), step("a")])).toContain("duplicate step id: a")
    expect(validatePipelineSteps([step("a", ["ghost"])])).toContain("step a depends on unknown step: ghost")
    expect(validatePipelineSteps([step("a", ["a"])])).toContain("step a cannot depend on itself")
    expect(validatePipelineSteps([step("a", ["b"]), step("b", ["a"])])).toContain(
      "pipeline dependency cycle: a -> b -> a",
    )
  })

  test("rejects a pipeline longer than its budget", () => {
    const steps = Array.from({ length: MAX_PIPELINE_STEPS + 1 }, (_, index) => step(`s${index}`))
    expect(validatePipelineSteps(steps)).toContain(`a pipeline is limited to ${MAX_PIPELINE_STEPS} steps`)
  })

  test("rejects a step without agent or prompt", () => {
    expect(validatePipelineSteps([{ id: "a", subagent_type: "", prompt: "x" }])).toContain(
      "every step needs a subagent_type",
    )
    expect(validatePipelineSteps([{ id: "a", subagent_type: "general", prompt: "  " }])).toContain(
      "every step needs a prompt",
    )
  })

  test("finds a cycle without mutating the steps", () => {
    expect(pipelineCycle([step("a", ["b"]), step("b", ["a"])])).toEqual(["a", "b", "a"])
    expect(pipelineCycle([step("a", ["b"]), step("b")])).toBeUndefined()
  })
})

describe("task pipeline scheduling", () => {
  test("a chain becomes one wave per step", () => {
    expect(pipelineWaves([step("a"), step("b", ["a"]), step("c", ["b"])])).toEqual([["a"], ["b"], ["c"]])
  })

  test("independent steps share the first wave", () => {
    expect(pipelineWaves([step("a"), step("b"), step("c", ["a"])])).toEqual([["a", "b"], ["c"]])
  })

  test("an unbreakable graph yields no wave, and the validator reports the cycle", () => {
    expect(pipelineWaves([step("a", ["b"]), step("b", ["a"])])).toEqual([])
  })

  test("only an all-read wave runs concurrently", () => {
    expect(waveRunsTogether([step("a", undefined, "read"), step("b", undefined, "read")])).toBe(true)
    expect(waveRunsTogether([step("a", undefined, "read"), step("b")])).toBe(false)
    expect(waveRunsTogether([step("a")])).toBe(false)
  })
})

describe("task pipeline references", () => {
  test("substitutes a step output and a step session", () => {
    const results = new Map([["a", result({ id: "a", sessionID: "ses_a" })]])
    expect(applyStepRefs("read ${steps.a.output} then ${steps.a.session}", results)).toContain("a done")
    expect(applyStepRefs("session ${steps.a.session}", results)).toBe("session ses_a")
  })

  test("leaves an unknown reference literal so the mistake stays visible", () => {
    expect(applyStepRefs("read ${steps.ghost.output}", new Map())).toBe("read ${steps.ghost.output}")
  })

  test("bounds a long step output", () => {
    const long = result({ id: "a", output: "x".repeat(5000) })
    const substituted = applyStepRefs("${steps.a.output}", new Map([["a", long]]), 100)
    expect(substituted).toContain("… [4900 chars omitted]")
    expect(substituted.length).toBeLessThan(200)
  })
})

describe("task pipeline report", () => {
  test("renders a completed pipeline", () => {
    const rendered = renderPipeline([result({ id: "a" }), result({ id: "b" })])
    expect(rendered).toContain('<pipeline state="completed" steps="2">')
    expect(rendered).toContain('id="a"')
    expect(rendered).toContain("<guidance>")
  })

  test("a failed step makes the pipeline partial and names the reason of a skip", () => {
    const rendered = renderPipeline([
      result({ id: "a" }),
      result({ id: "b", state: "failed", output: "", reason: "Unknown agent type: ghost" }),
      result({ id: "c", state: "skipped", output: "", reason: "dependency b did not complete" }),
    ])
    expect(rendered).toContain('<pipeline state="partial" steps="3">')
    expect(rendered).toContain('state="skipped" reason="dependency b did not complete"')
  })

  test("all steps failed means the pipeline failed", () => {
    const rendered = renderPipeline([result({ id: "a", state: "failed", output: "" })])
    expect(rendered).toContain('<pipeline state="failed" steps="1">')
  })
})
