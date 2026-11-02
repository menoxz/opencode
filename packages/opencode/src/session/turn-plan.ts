import { Schema, Types } from "effect"
import { expectationAnchors, judgeExpectation } from "./progress"

// Brique 1 — engagement borné, transitoire, réconcilié, à autorité basse.
//
// A turn that leaves work open declares four bounded fields: the one action it
// will take next, the observation that proves it worked, a fallback, and what
// ends the turn. The plan is a *prediction*, not a fact, so it never enters the
// message history: it lives in session-keyed module state, is replaced at each
// turn instead of accumulating, and is consumed exactly once.
//
// The lifecycle has two stages because of when the prediction becomes testable.
// A plan declared on step K predicts step K+1, whose observation only exists on
// step K+2. Comparing it any earlier would face it with what the model already
// held when it declared — unfalsifiable. So the next turn *reminds* the plan as
// the standing commitment, and the turn after *settles* it against the
// observation its action actually produced.
//
// State is module-level and session-keyed rather than an Effect service, for the
// same reason as `ContextLedger`: reconciliation must run on every turn path with
// no layer wiring to forget.
//
// Authority is the lowest of the loop. The plan may only refine the ambiguous
// "no executable action" case while the idle budget allows; it can never relax a
// wait, a user question, the step limit, or a safety stop.

export const MAX_FIELD_CHARS = 240
export const MAX_CAPSULE_CHARS = 1_600
export const MAX_SALIENT_TOKENS = 12
export const MAX_ACTIONS = 8
export const MAX_ACTION_CHARS = 120

export const TurnPlanSchema = Schema.Struct({
  intent: Schema.String,
  expect: Schema.String,
  // Named targets of the batch. The list exists to *produce names*: an outcome sentence
  // ("inspect the package") offers nothing to batch on, while three named targets do.
  // It is deliberately not a quota — requiring three actions would make the model invent
  // a third when one is correct, which is the failure mode measured on the runtime nudge.
  actions: Schema.optional(Schema.Array(Schema.String)),
  onFail: Schema.optional(Schema.String),
  stopIf: Schema.optional(Schema.String),
}).annotate({ identifier: "TurnPlan" })
export type TurnPlan = Types.DeepMutable<Schema.Schema.Type<typeof TurnPlanSchema>>

/** Retained sessions before the oldest plan is evicted; a long run must not grow one map without bound. */
export const MAX_SESSIONS = 200

type Entry = { plan: TurnPlan; step?: number; declaredAt: number; reminded: boolean }

const plans = new Map<string, Entry>()

function clip(value: string | undefined, max = MAX_FIELD_CHARS): string | undefined {
  const text = value?.replace(/\s+/g, " ").trim()
  if (!text) return undefined
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

/** Named targets, clipped and capped; an empty list is no list at all. */
function clipActions(actions: readonly string[] | undefined): string[] | undefined {
  const named = (actions ?? [])
    .map((action) => clip(action, MAX_ACTION_CHARS))
    .filter((action): action is string => action !== undefined)
  if (named.length === 0) return undefined
  return named.slice(0, MAX_ACTIONS)
}

function bounded(capsule: string): string {
  return capsule.length > MAX_CAPSULE_CHARS ? `${capsule.slice(0, MAX_CAPSULE_CHARS - 1)}…` : capsule
}

/** A plan without both an intent and an expected observation is not an engagement. */
export function normalize(plan: TurnPlan): TurnPlan | undefined {
  const intent = clip(plan.intent)
  const expect = clip(plan.expect)
  if (!intent || !expect) return undefined
  // Porte fermee : la liste n'est meme pas conservee. Sinon un bras temoin qui remplit le
  // champ (2 runs sur 4 l'ont fait, mesure 2026-10-23) beneficierait quand meme de la
  // restitution, et la comparaison ne mesurerait plus la fonctionnalite.
  const actions = actionsEnabled() ? clipActions(plan.actions) : undefined
  return { intent, expect, actions, onFail: clip(plan.onFail), stopIf: clip(plan.stopIf) }
}

/** Field-by-field identity of two plans, used to detect a re-declaration. */
export function samePlan(a: TurnPlan | undefined, b: TurnPlan | undefined): boolean {
  if (!a || !b) return false
  return (
    a.intent === b.intent &&
    a.expect === b.expect &&
    a.onFail === b.onFail &&
    a.stopIf === b.stopIf &&
    (a.actions ?? []).join("\u0000") === (b.actions ?? []).join("\u0000")
  )
}

/**
 * Record the turn's engagement, replacing any plan already held for the session.
 * Returns the normalized plan, or `undefined` when the declaration is too
 * incomplete to bind anything.
 *
 * A re-declaration of the *same* plan is not a new engagement. Measured on live
 * traffic: the protocol asked for a declaration on every turn, so 2 279 steps
 * carried nothing but a `turn_plan` call — a full model round-trip per step for
 * a receipt. Identity is therefore preserved rather than replaced: the reminder
 * stage is kept, so an unchanged plan still reaches `settle` instead of being
 * pushed back to `reminded: false` for ever.
 */
export function declare(sessionID: string, plan: TurnPlan, step?: number): TurnPlan | undefined {
  const normalized = normalize(plan)
  if (!normalized) return undefined
  const held = plans.get(sessionID)
  if (held && samePlan(held.plan, normalized)) {
    held.declaredAt = Date.now()
    if (step !== undefined) held.step = step
    return normalized
  }
  // Re-insert so the eviction order below follows recency, not first write.
  plans.delete(sessionID)
  if (plans.size >= MAX_SESSIONS) {
    const oldest = plans.keys().next()
    if (!oldest.done) plans.delete(oldest.value)
  }
  plans.set(sessionID, { plan: normalized, step, declaredAt: Date.now(), reminded: false })
  return normalized
}

export function current(sessionID: string): Entry | undefined {
  return plans.get(sessionID)
}

export function clear(sessionID: string): void {
  plans.delete(sessionID)
}

/**
 * First sighting of the plan declared on the previous step: the turn's own
 * commitment, restated before the model acts on it. Returns `undefined` once it
 * has been reminded, which is what hands the plan over to `settle`.
 */
export function reminder(sessionID: string): TurnPlan | undefined {
  const entry = plans.get(sessionID)
  if (!entry || entry.reminded) return undefined
  entry.reminded = true
  return entry.plan
}

/**
 * Three outcomes, not two. `unclear` is the abstention the comparator returns when
 * the declaration names no literal or the literal appears without its context: the
 * turn must neither claim the work done nor redo it as if it had failed.
 */
export type ReconcileVerdict = "no-plan" | "missed" | "confirmed" | "unclear"

const SALIENT = /\p{L}{4,}/gu

/** Display-only derivation of what was not seen; the verdict itself is `judgeExpectation`. */
function unobservedTokens(plan: TurnPlan, observation: string): readonly string[] {
  const text = observation.toLowerCase()
  return [...new Set(plan.expect.toLowerCase().match(SALIENT) ?? [])]
    .filter((token) => !text.includes(token))
    .slice(0, MAX_SALIENT_TOKENS)
}

/**
 * Settle a reminded plan against the observation its action produced. The verdict
 * delegates to the single comparator the session layer already uses, so "the
 * expectation held" has exactly one definition. Consuming the plan here is what
 * keeps it transient: it answers exactly one turn. An unreminded entry is left
 * alone — it still owes its own reminder.
 */
export function settle(
  sessionID: string,
  observation: string,
): { verdict: ReconcileVerdict; plan?: TurnPlan; missed: readonly string[] } {
  const entry = plans.get(sessionID)
  if (!entry || !entry.reminded) return { verdict: "no-plan", missed: [] }
  plans.delete(sessionID)
  const verdict = judgeExpectation(observation, entry.plan.expect)
  return {
    verdict,
    plan: entry.plan,
    missed: verdict === "confirmed" ? [] : unobservedTokens(entry.plan, observation),
  }
}

/**
 * The plan's only influence on the loop decision. It refines `none` — the
 * ambiguous "no executable action" — and nothing else: a confirmed expectation
 * lets the turn stop, an unmet *or unproven* one keeps the declared work
 * actionable within the idle budget. Abstention therefore costs a turn, never a
 * false success. `undefined` leaves the harness's own inference untouched.
 */
export function declaredIntent(
  verdict: ReconcileVerdict,
  plan: TurnPlan | undefined,
): "execute" | "none" | undefined {
  if (!plan || verdict === "no-plan") return undefined
  return verdict === "confirmed" ? "none" : "execute"
}

const VERDICT_TEXT: Record<"confirmed" | "missed" | "unclear", string> = {
  confirmed: "confirmed — every literal declared in the expectation is present, in context.",
  missed: "missed — a literal declared in the expectation is absent from the observation.",
  unclear:
    "unproven — the observation does not settle it: the expectation names no checkable literal, or its literal appeared without the declared context.",
}

/** Bounded restatement of the standing commitment, injected on the turn it predicts. */
export function renderCommitment(plan: TurnPlan): string {
  return bounded(
    [
      `<turn-plan authority="inferred" stage="commitment">`,
      "You declared this engagement for the current step. It is a prediction, not a fact.",
      `- Intent: ${plan.intent}`,
      `- Expected: ${plan.expect}`,
      // Restating the names is the point: they are what survives the model forgetting the
      // rule mid-run, because they come back as content rather than as a general instruction.
      ...(actionsEnabled() && plan.actions?.length
        ? [`- Named actions, do them together where independent: ${plan.actions.join(" ; ")}`]
        : []),
      ...(plan.onFail ? [`- Declared fallback: ${plan.onFail}`] : []),
      ...(plan.stopIf ? [`- Declared stop condition: ${plan.stopIf}`] : []),
      "Take that action now. If the observation contradicts the expectation, run the fallback or re-plan.",
      "</turn-plan>",
    ].join("\n"),
  )
}

const RECONCILIATION_TAIL: Record<"confirmed" | "missed" | "unclear", string> = {
  confirmed: "The expectation held: treat the declared action as done unless new evidence contradicts it.",
  missed:
    "The expectation did not hold: run the declared fallback or re-plan from the real observation, and never assume success.",
  unclear:
    "The expectation was NOT proven, which is not the same as failing: do not treat the work as done and do not redo it blindly. Check it against a literal the harness can read (exit code, path, count, symbol) or re-plan.",
}

/** Bounded reconciliation of a reminded plan against the observation it produced. */
export function render(input: {
  plan: TurnPlan
  verdict: "confirmed" | "missed" | "unclear"
  missed: readonly string[]
}): string {
  return bounded(
    [
      `<turn-plan authority="inferred" stage="reconciliation">`,
      "The engagement you declared two steps ago is now reconciled against the real observation. The plan was a prediction, not a fact.",
      `- Declared intent: ${input.plan.intent}`,
      `- Declared expectation: ${input.plan.expect}`,
      `- Reconciliation: ${VERDICT_TEXT[input.verdict]}`,
      ...(input.missed.length > 0 ? [`- Not observed: ${input.missed.join(", ")}`] : []),
      ...(input.plan.onFail ? [`- Declared fallback: ${input.plan.onFail}`] : []),
      RECONCILIATION_TAIL[input.verdict],
      "</turn-plan>",
    ].join("\n"),
  )
}

/**
 * Whether the turn-plan protocol is available. Single source of truth shared by
 * the tool registry and the prompt assembly: registering the tool on the config
 * while the prompt sites checked the environment flag alone left the model with
 * a tool it was never told to use.
 */
export function enabled(input: { flag: boolean; config?: boolean }): boolean {
  return input.flag || input.config === true
}

/**
 * Whether named actions are asked for and restated. **Off by default**: the field is not
 * disproven but it is not proven either. A/B at n=10 per arm on a free model gave
 * steps 3,40 vs 3,60 (t = −0,64) and identical effective coverage (1,90/6 both) — no
 * effect beyond noise. A field that adds a line to the injected protocol without a
 * measured benefit is a debt, so it is opt-in: `OPENCODE_TURN_PLAN_ACTIONS=1`.
 *
 * The n=4 result that first looked favourable (−1,00 step, +1,50 coverage) did not
 * survive: it was variance, which is why the earlier criterion had no noise margin.
 */
export function actionsEnabled(): boolean {
  return process.env.OPENCODE_TURN_PLAN_ACTIONS === "1"
}

/** Whether an expectation names anything a tool output can be checked against. */
export function checkable(expect: string): boolean {
  return expectationAnchors(expect).length > 0
}

/**
 * The protocol the model is asked to follow on every turn. It frames the turn as
 * a batch, not a single action: a one-action frame spends a whole turn on work
 * that was already ready, which made the tool accountable without ever making it
 * economical.
 */
export function instruction(): string {
  return [
    "<turn_plan_protocol>",
    "Declare with the `turn_plan` tool only when the batch CHANGES, and always in the same message as the calls it names. A turn that opens with a `turn_plan` call and nothing else has spent a whole step on a receipt: measured on this harness, that pattern cost 2 279 steps and 46 million input tokens. If a plan is already in force and still holds, declare nothing and get to work.",
    "- `intent`: the bounded OUTCOME this turn delivers, as an imperative. Group every independent action you can complete now and run them together (parallel tool calls) instead of spending the turn on one step.",
    "- `expect`: the observation that proves the whole batch landed, as a concrete artifact: an exit code, a file path, a count, or a symbol. Name a literal, because prose like \"tests pass\" contains nothing the harness can read and is never counted as confirmed.",
    ...(actionsEnabled()
      ? [
          "- `actions`: the concrete targets this batch touches (file, route, symbol). Name them instead of summarising the work: a named target can be batched, a vague outcome cannot. Not a quota — list only what you already know, and never invent an action to reach a count.",
        ]
      : []),
    "- `on_fail`: the bounded fallback if it does not (optional).",
    "- `stop_if`: what ends the turn (optional).",
    "Finish the batch in this turn. Declare only what genuinely remains: a plan that restates a step you could have completed wastes the turn.",
    "Never re-declare an unchanged plan: the harness restates it for you, and an identical declaration records nothing new.",
    "This is a prediction, not a fact: the harness restates it next turn, then shows the real observation against it.",
    "Keep the plan out of your visible answer: declare it here instead of restating it as prose in your reply.",
    "Never declare a plan you will not execute.",
    "</turn_plan_protocol>",
  ].join("\n")
}
