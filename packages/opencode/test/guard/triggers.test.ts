import { describe, expect, test } from "bun:test"
import {
  compileGuard,
  GuardDefinitionError,
  selectGuards,
  shouldInject,
  type CompiledGuard,
  type GuardState,
} from "../../src/guard/triggers"

function state(overrides: Partial<GuardState> = {}): GuardState {
  return {
    step: 1,
    turn: 1,
    stepsInTurn: 1,
    toolCallsInTurn: 0,
    tokensSinceLastGuard: 0,
    contextRatio: 0.1,
    afterCompaction: false,
    errorStreak: 0,
    repeatAction: 0,
    turnsSinceInjection: 0,
    paths: [],
    ...overrides,
  }
}

function guard(name: string, when: Record<string, unknown>, body = "consigne"): CompiledGuard {
  return compileGuard({ name, body, when })
}

describe("guard triggers", () => {
  test("a numeric comparison fires only when satisfied", () => {
    const g = guard("delegate", { tool_calls_in_turn: ">= 4" })
    expect(shouldInject(g, state({ toolCallsInTurn: 3 })).inject).toBe(false)
    expect(shouldInject(g, state({ toolCallsInTurn: 4 })).inject).toBe(true)
  })

  test("the reason carries the observed value, not just the threshold", () => {
    const verdict = shouldInject(guard("delegate", { tool_calls_in_turn: ">= 4" }), state({ toolCallsInTurn: 7 }))
    expect(verdict.reasons).toEqual(["tool_calls_in_turn>=4 (7)"])
  })

  test("several conditions are ANDed", () => {
    const g = guard("both", { tool_calls_in_turn: ">= 4", context_ratio: ">= 0.65" })
    expect(shouldInject(g, state({ toolCallsInTurn: 5, contextRatio: 0.3 })).inject).toBe(false)
    expect(shouldInject(g, state({ toolCallsInTurn: 5, contextRatio: 0.7 })).inject).toBe(true)
  })

  test("a boolean trigger reads the flag", () => {
    const g = guard("after-compact", { after_compaction: true })
    expect(shouldInject(g, state({ afterCompaction: false })).inject).toBe(false)
    expect(shouldInject(g, state({ afterCompaction: true })).inject).toBe(true)
  })

  test("a boolean trigger also accepts the frontmatter spelling", () => {
    expect(shouldInject(guard("b", { after_compaction: "= true" }), state({ afterCompaction: true })).inject).toBe(true)
  })

  test("path_match selects the guards that concern the files in play", () => {
    const g = guard("webui", { path_match: "**/*.tsx" })
    expect(shouldInject(g, state({ paths: ["packages/opencode/src/skill/index.ts"] })).inject).toBe(false)
    expect(shouldInject(g, state({ paths: ["packages/webui/src/app.tsx"] })).inject).toBe(true)
  })

  test("an enum trigger restricts the guard to one agent", () => {
    const g = guard("plan-only", { agent: "plan" })
    expect(shouldInject(g, state({ agent: "build" })).inject).toBe(false)
    expect(shouldInject(g, state({ agent: "plan" })).inject).toBe(true)
  })

  test("an unknown trigger is refused, naming the known ones", () => {
    expect(() => guard("bad", { nombre_de_steps: ">= 3" })).toThrow(GuardDefinitionError)
    expect(() => guard("bad", { nombre_de_steps: ">= 3" })).toThrow(/unknown trigger "nombre_de_steps"/)
  })

  test("a comparison that cannot be parsed is refused", () => {
    expect(() => guard("bad", { tool_calls_in_turn: "beaucoup" })).toThrow(/expects a comparison/)
  })

  test("a guard without any trigger is refused", () => {
    expect(() => guard("empty", {})).toThrow(/no trigger/)
  })

  test("selection prefers the more predictive trigger", () => {
    const late = guard("tool-calls", { tool_calls_in_turn: ">= 1" }, "AAAA")
    const tokens = guard("tokens", { since_last_tokens: ">= 1" }, "BBBB")
    const { selected } = selectGuards([late, tokens], state({ toolCallsInTurn: 9, tokensSinceLastGuard: 9 }))
    expect(selected.map((entry) => entry.guard.name)).toEqual(["tokens", "tool-calls"])
  })

  test("selection honours the count cap and reports what it dropped", () => {
    const first = guard("tokens", { since_last_tokens: ">= 1" }, "AAAA")
    const second = guard("context", { context_ratio: ">= 0.1" }, "BBBB")
    const { selected, skipped } = selectGuards([first, second], state({ tokensSinceLastGuard: 9 }), { max: 1 })
    expect(selected).toHaveLength(1)
    expect(selected[0]?.guard.name).toBe("tokens")
    expect(skipped.some((entry) => entry.name === "context")).toBe(true)
  })

  test("selection honours the character budget", () => {
    const big = guard("tokens", { since_last_tokens: ">= 1" }, "x".repeat(700))
    const { selected, skipped } = selectGuards([big], state({ tokensSinceLastGuard: 9 }), { maxChars: 600 })
    expect(selected).toHaveLength(0)
    expect(skipped.some((entry) => entry.name === "tokens")).toBe(true)
  })

  test("a guard that does not fire is never selected", () => {
    const g = guard("tokens", { since_last_tokens: ">= 1000" }, "AAAA")
    expect(selectGuards([g], state({ tokensSinceLastGuard: 10 })).selected).toHaveLength(0)
  })

  test("max_per_turn stops a guard that already fired its quota", () => {
    const g = compileGuard({
      name: "quota",
      body: "AAAA",
      when: { since_last_tokens: ">= 1" },
      limits: { max_per_turn: 2 },
    })
    const under = selectGuards([g], state({ tokensSinceLastGuard: 9, firedThisTurn: { quota: 1 } }))
    expect(under.selected).toHaveLength(1)

    const atQuota = selectGuards([g], state({ tokensSinceLastGuard: 9, firedThisTurn: { quota: 2 } }))
    expect(atQuota.selected).toHaveLength(0)
    expect(atQuota.skipped.some((entry) => entry.name === "quota")).toBe(true)
  })

  test("a guard without limits is only bounded by the step budget", () => {
    const g = guard("free", { since_last_tokens: ">= 1" }, "AAAA")
    const { selected } = selectGuards([g], state({ tokensSinceLastGuard: 9, firedThisTurn: { free: 99 } }))
    expect(selected).toHaveLength(1)
  })

  // L'axe utile en session est le step, pas le tour : une consigne doit revenir à mesure que le fil
  // s'allonge. `max_per_turn: 1` en faisait un événement de tour, invisible sur un tour de 40 steps.
  test("min_steps_between lets a guard fire again inside the same turn", () => {
    const g = compileGuard({
      name: "reminder",
      body: "AAAA",
      when: { tool_calls_in_turn: ">= 1" },
      limits: { min_steps_between: 3 },
    })
    // step 5, dernier tir au step 4 : trop tôt, on saute.
    expect(
      selectGuards([g], state({ step: 5, toolCallsInTurn: 9, lastFiredStep: { reminder: 4 } })).selected,
    ).toHaveLength(0)
    // step 7 : trois steps d'écart, la garde revient — sans changer de tour.
    expect(
      selectGuards([g], state({ step: 7, toolCallsInTurn: 9, lastFiredStep: { reminder: 4 } })).selected,
    ).toHaveLength(1)
  })

  test("a guard never fired yet is not delayed by min_steps_between", () => {
    const g = compileGuard({
      name: "first",
      body: "AAAA",
      when: { since_last_tokens: ">= 1" },
      limits: { min_steps_between: 10 },
    })
    expect(selectGuards([g], state({ step: 1, tokensSinceLastGuard: 22000 })).selected).toHaveLength(1)
  })

  test("min_steps_between is validated and named when wrong", () => {
    expect(() =>
      compileGuard({ name: "bad", body: "x", when: { since_last_tokens: ">= 1" }, limits: { min_steps_between: 0 } }),
    ).toThrow(/limit "min_steps_between" expects an integer >= 1/)
  })

  test("an unknown limit is refused, naming the known one", () => {
    expect(() =>
      compileGuard({ name: "bad", body: "x", when: { since_last_tokens: ">= 1" }, limits: { par_session: 3 } }),
    ).toThrow(/unknown limit "par_session" \(known: max_per_turn, min_steps_between\)/)
  })

  test("a non-integer max_per_turn is refused", () => {
    expect(() =>
      compileGuard({ name: "bad", body: "x", when: { since_last_tokens: ">= 1" }, limits: { max_per_turn: 0 } }),
    ).toThrow(/expects an integer >= 1/)
  })

  // Couverture des dix déclencheurs de la spec : chacun doit être accepté au chargement ET tirer sur
  // un état construit pour lui. Sans ce test, « implémenté » signifierait seulement « parsé ».
  test("every trigger of the spec compiles and fires on its own state", () => {
    const cases: { key: string; value: unknown; state: Partial<GuardState> }[] = [
      { key: "since_last_tokens", value: ">= 100", state: { tokensSinceLastGuard: 200 } },
      { key: "context_ratio", value: ">= 0.5", state: { contextRatio: 0.7 } },
      { key: "after_compaction", value: true, state: { afterCompaction: true } },
      { key: "tool_calls_in_turn", value: ">= 3", state: { toolCallsInTurn: 4 } },
      { key: "error_streak", value: ">= 2", state: { errorStreak: 2 } },
      { key: "repeat_action", value: ">= 2", state: { repeatAction: 2 } },
      { key: "steps_in_turn", value: ">= 5", state: { stepsInTurn: 5 } },
      { key: "path_match", value: "**/*.tsx", state: { paths: ["src/app.tsx"] } },
      { key: "turns_since_injection", value: ">= 3", state: { turnsSinceInjection: 3 } },
      { key: "agent", value: "plan", state: { agent: "plan" } },
    ]
    expect(cases).toHaveLength(10)
    for (const item of cases) {
      const g = guard("g-" + item.key, { [item.key]: item.value })
      const verdict = shouldInject(g, state(item.state))
      expect({ key: item.key, inject: verdict.inject }).toEqual({ key: item.key, inject: true })
    }
  })

  // --- tool_calls : nombre d'appels d'un outil nommé ---

  test("tool_calls fires on the call count of the named tool", () => {
    const g = guard("bash-heavy", { tool_calls: { bash: ">= 3" } })
    expect(shouldInject(g, state({ toolCallsByName: { bash: 2 } })).inject).toBe(false)
    const verdict = shouldInject(g, state({ toolCallsByName: { bash: 5 } }))
    expect(verdict.inject).toBe(true)
    expect(verdict.reasons).toEqual(["tool_calls.bash>=3 (5)"])
  })

  test("tool_calls counts per tool, not the total", () => {
    const g = guard("grep-heavy", { tool_calls: { grep: ">= 2" } })
    expect(shouldInject(g, state({ toolCallsByName: { bash: 9, grep: 1 } })).inject).toBe(false)
    expect(shouldInject(g, state({ toolCallsByName: { bash: 9, grep: 2 } })).inject).toBe(true)
  })

  test("an absent tool counts as zero instead of making the guard throw", () => {
    const g = guard("task-heavy", { tool_calls: { task: ">= 1" } })
    expect(shouldInject(g, state({ toolCallsByName: {} })).inject).toBe(false)
    expect(shouldInject(g, state({ toolCallsByName: { bash: 4 } })).inject).toBe(false)
  })

  test("a tool name that does not exist is refused when the registry is known", () => {
    expect(() =>
      compileGuard({
        name: "typo",
        body: "x",
        when: { tool_calls: { bsh: ">= 3" } },
        knownTools: ["bash", "read", "grep"],
      }),
    ).toThrow(/unknown tool "bsh" \(known: bash, grep, read\)/)
  })

  test("the same guard is accepted when the tool exists", () => {
    const g = compileGuard({
      name: "ok",
      body: "x",
      when: { tool_calls: { bash: ">= 3" } },
      knownTools: ["bash", "read"],
    })
    expect(g.tools).toEqual([{ tool: "bash", operator: ">=", value: 3 }])
  })

  test("an empty tool_calls map is refused, an unparsable comparison too", () => {
    expect(() => guard("empty-tools", { tool_calls: {} })).toThrow(/is empty/)
    expect(() => guard("bad-tools", { tool_calls: { bash: "souvent" } })).toThrow(/expects a comparison/)
    expect(() => guard("bad-shape", { tool_calls: "bash" })).toThrow(/expects a map of tool name/)
  })

  // Un compteur unique est starvation-privé : la première garde qui tire le remet à zéro, donc une
  // garde à seuil haut ne l'atteint jamais. Chaque garde doit mesurer sa propre distance.
  test("a high-threshold guard is not starved by a guard that fires first", () => {
    const late = guard("interpret-request", { since_last_tokens: ">= 10000" })
    const verdict = shouldInject(late, state({ tokensSinceLastGuard: 0, tokensSinceGuard: { "interpret-request": 12000 } }))
    expect(verdict.inject).toBe(true)
    expect(verdict.reasons).toEqual(["since_last_tokens>=10000 (12000)"])
  })

  test("without a per-guard counter the global one is used as fallback", () => {
    const g = guard("interpret-request", { since_last_tokens: ">= 10000" })
    expect(shouldInject(g, state({ tokensSinceLastGuard: 5000, tokensSinceGuard: {} })).inject).toBe(false)
    expect(shouldInject(g, state({ tokensSinceLastGuard: 11000, tokensSinceGuard: {} })).inject).toBe(true)
  })

  test("a guard made only of tool_calls still counts as triggered configuration", () => {
    const g = guard("only-tools", { tool_calls: { read: ">= 1" } })
    expect(shouldInject(g, state({ toolCallsByName: { read: 1 } })).inject).toBe(true)
  })
})

describe("session signals", () => {
  /**
   * `step` et `steps_in_turn` sont remis à zéro à chaque run : une garde « la session a dépassé
   * 100 appels » ne pouvait donc jamais tirer. `session_calls` porte le cumul de la session.
   */
  test("session_calls drives a session-level threshold, independent of the step", () => {
    const g = guard("session-length", { session_calls: ">= 100" })
    expect(shouldInject(g, state({ sessionCalls: 99 })).inject).toBe(false)
    expect(shouldInject(g, state({ sessionCalls: 100, step: 3 })).inject).toBe(true)
    expect(shouldInject(g, state({ sessionCalls: 100 })).reasons).toEqual(["session_calls>=100 (100)"])
  })

  test("a guard without the signal sees zero rather than a crash", () => {
    const g = guard("session-length", { session_calls: ">= 100" })
    expect(shouldInject(g, state()).inject).toBe(false)
  })
})

describe("per-guard turn counter", () => {
  /**
   * Un compteur global de tours depuis la dernière injection ne peut pas servir : les gardes
   * fréquentes (delegate/proof) le remettent à zéro à chaque tour. On mesure donc par garde.
   */
  test("turns_since_injection is measured per guard, with a global fallback", () => {
    const g = guard("session-length", { turns_since_injection: ">= 3" })
    expect(shouldInject(g, state({ turnsSinceInjection: 10, turnsSinceGuard: { "session-length": 2 } })).inject).toBe(
      false,
    )
    expect(shouldInject(g, state({ turnsSinceInjection: 10, turnsSinceGuard: { "session-length": 3 } })).inject).toBe(
      true,
    )
    expect(shouldInject(g, state({ turnsSinceInjection: 3 })).inject).toBe(true)
  })
})
