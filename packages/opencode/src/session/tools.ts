import { Agent } from "@/agent/agent"
import { Provider } from "@/provider/provider"
import { ProviderTransform } from "@/provider/transform"
import { MCP } from "@/mcp"
import { Permission } from "@/permission"
import { Tool } from "@/tool/tool"
import { ToolJsonSchema } from "@/tool/json-schema"
import { ToolRegistry } from "@/tool/registry"
import { Truncate } from "@/tool/truncate"
import { isLeanAgent, LEAN_DYNAMIC_SLOT_MARGIN } from "@/tool/lean-output-policy"
import { ModelID } from "@/provider/schema"
import { Plugin } from "@/plugin"
import type { TaskPromptOps } from "@/tool/task"
import type { SecurityMode } from "@/tool/security"
import { type Tool as AITool, tool, jsonSchema, type ToolExecutionOptions, asSchema } from "ai"
import { Cause, Effect, Exit, Option } from "effect"
import { FetchHttpClient, HttpClient } from "effect/unstable/http"
import { JevHooks } from "@/jev/hooks"
import { JevRelevance } from "@/jev/relevance"
import { JevTools } from "@/jev/tools"
import * as JevState from "@/jev/state"
import { MessageV2 } from "./message-v2"
import * as Session from "./session"
import { SessionProcessor } from "./processor"
import { PartID } from "./schema"
import * as Log from "@opencode-ai/core/util/log"
import { EffectBridge } from "@/effect/bridge"
import { Config } from "@/config/config"
import { RuntimeFlags } from "@/effect/runtime-flags"
import { codeModeEnabled } from "@/tool/run-code-config"
import type { Invoker as CodeModeInvoker } from "@/tool/run-code"
import type { NestedAttachment } from "@/tool/run-code-runtime"
import { ToolCatalog, type PreparedTool } from "./tool-catalog"
import { ToolExecutionMetadata } from "./tool-execution-metadata"
import { derivePhaseCapsule } from "./phase-capsule"
import * as Environment from "./environment"
import { environmentStateEnabled } from "./environment"
import * as Progress from "./progress"
import * as ContextLedger from "./context-ledger"
import { isActiveGoal, type GoalState } from "./goal-state"

const log = Log.create({ service: "session.tools" })
const TOOL_SEARCH_ID = "tool_search"
// The tools that move a live objective forward. A model that cannot reach them
// can only assert completion in prose — the exact failure this harness exists to
// prevent — so they are pinned whenever a goal is active (see `core` below).
const GOAL_LIFECYCLE_TOOLS = ["edit_objective", "complete_objective"] as const
const activations = new ToolCatalog.ActivationStore()
// The lean catalog ships these tools plus `tool_search`; tool_search is told
// not to chase core capabilities, so a missing write tool is unreachable. The
// memory policy mandates store/update/delete/consolidate, hence their presence
// here next to the hot-path retrieve.
const LEAN_CORE_TOOLS = [
  "invalid",
  "inspect_batch",
  "read",
  "glob",
  "grep",
  "repo_overview",
  "apply_patch",
  "edit",
  "write",
  "bash",
  "skill",
  "todowrite",
  "question",
  "task",
  "llm-memory-tool_memory_retrieve",
  "llm-memory-tool_memory_store",
  "llm-memory-tool_memory_update",
  "llm-memory-tool_memory_delete",
  "llm-memory-tool_memory_consolidate",
] as const
const LEAN_PHASE_CORE = {
  discovery: LEAN_CORE_TOOLS,
  implementation: LEAN_CORE_TOOLS,
  unknown: LEAN_CORE_TOOLS,
} as const

export function leanPhaseCoreTools(phase: keyof typeof LEAN_PHASE_CORE) {
  return LEAN_PHASE_CORE[phase]
}

// Composition of the always-present core set. Kept pure so the pinning rules —
// notably "a live objective keeps its lifecycle tools" — are testable without
// standing up the whole tool resolver.
export function leanCoreTools(input: {
  phase: keyof typeof LEAN_PHASE_CORE
  environmentState: boolean
  goalActive: boolean
  codeMode?: boolean
}): string[] {
  return [
    ...LEAN_PHASE_CORE[input.phase],
    ...(input.environmentState ? ["environment"] : []),
    ...(input.goalActive ? GOAL_LIFECYCLE_TOOLS : []),
    // NORME-02/03: when the code mode is on, run_code is a mandatory lean core
    // tool, otherwise the lean selector may hide it and the guard still passes.
    ...(input.codeMode ? ["run_code"] : []),
  ]
}

// The cap must leave room for dynamic activations, not merely fit the mandatory
// tools: with max_tools=14 and 12 mandatory tools only one MCP slot was left and
// every tool_search evicted the previous activation.
export function leanDynamicCapVerdict(input: { configuredMax: number; requiredCount: number }) {
  const minimum = input.requiredCount + LEAN_DYNAMIC_SLOT_MARGIN
  if (input.configuredMax >= minimum) return { ok: true as const, minimum }
  return {
    ok: false as const,
    minimum,
    reason: `Lean dynamic tool cap ${input.configuredMax} is too small: ${input.requiredCount} mandatory tools + ${LEAN_DYNAMIC_SLOT_MARGIN} dynamic slots require at least ${minimum} (hot_path.max_tools)`,
  }
}

// Historical tool calls can reach the model as elided renderings, and a model that
// reproduces one executes a truncated command, patch or prompt with no visible sign
// of loss. The marker only ever terminates an elided value, so an argument ending in
// one is corruption rather than intent — refuse it and let the model resend.
const ELIDED_ARGUMENT = /(?:… \[\d+ chars\]|\[\+\d+ more items\])"/

// A bridged code-mode call runs the same wrapped tool, but it is not a model step:
// context dedup/presence must never replace real I/O with a "[coalesced]/[present]"
// notice, and its intermediates must not claim slots the model was never shown.
function isCodeModeNested(options: unknown) {
  const context = (options as { experimental_context?: unknown } | undefined)?.experimental_context
  return typeof context === "object" && context !== null && (context as { codeModeNested?: unknown }).codeModeNested === true
}

function elidedArgument(args: Record<string, unknown>) {
  return ELIDED_ARGUMENT.test(JSON.stringify(args) ?? "")
}

export function deriveStrictToolAllowlist(rules: readonly { permission: string; action: string }[]) {
  if (!rules.some((rule) => rule.permission === "*" && rule.action === "deny")) return undefined
  return new Set(rules.filter((rule) => rule.permission !== "*" && rule.action === "allow").map((rule) => rule.permission))
}

export const SAFE_PARALLEL_LOCAL_TOOL_IDS = [
  "read",
  "glob",
  "grep",
  "inspect_batch",
  "repo_overview",
  "session_context",
  "session_info",
] as const

export const resolve = Effect.fn("SessionTools.resolve")(function* (input: {
  agent: Agent.Info
  model: Provider.Model
  session: Session.Info
  // The session snapshot is read before the turn's Goal/DoD state is ensured, so
  // the caller passes the freshly resolved contract to pin the lifecycle tools on
  // the very turn the contract is created.
  goalState?: GoalState | null
  processor: Pick<SessionProcessor.Handle, "message" | "updateToolCall" | "completeToolCall">
  bypassAgentCheck: boolean
  messages: MessageV2.WithParts[]
  promptOps: TaskPromptOps
  forceWriteTools?: boolean
  securityMode?: SecurityMode
  query?: string
  userTools?: Record<string, boolean>
}) {
  using _ = log.time("resolveTools")
  const tools: Record<string, AITool> = {}
  const run = yield* EffectBridge.make()
  const plugin = yield* Plugin.Service
  const permission = yield* Permission.Service
  const registry = yield* ToolRegistry.Service
  const mcp = yield* MCP.Service
  const truncate = yield* Truncate.Service
  const config = yield* Config.Service
  // Optional so tests and embedders that provide a partial layer keep working:
  // without the RuntimeFlags layer the env flag simply reads as off.
  const flags = Option.getOrUndefined(yield* Effect.serviceOption(RuntimeFlags.Service))
  const safeParallelLocal = new Set<string>(SAFE_PARALLEL_LOCAL_TOOL_IDS)
  const strictAllowlist = deriveStrictToolAllowlist(input.session.permission ?? [])

  type CatalogValue =
    | { source: "local"; item: Tool.Def; schema: ReturnType<typeof ProviderTransform.schema> }
    | { source: "mcp"; key: string; item: AITool; schema: ReturnType<typeof ProviderTransform.schema> }

  const cfg = yield* config.get()
  const hotPath = cfg.experimental?.hot_path
  const hotPathEnabled = hotPath?.enabled !== false
  const mcpVersion = mcp.catalogVersion ? yield* mcp.catalogVersion() : 0
  const registryVersion = yield* registry.catalogVersion()
  // Deux caches, pas un. La clé unique d'avant mêlait des valeurs qui bougent à des rythmes
  // très différents — `registryVersion` oscille 1↔2 et `mcpVersion` saute 1→3 à chaque
  // reconnexion MCP (mesuré le 2026-11-15 : `registry=1 mcp=1`, `registry=2 mcp=1`,
  // `registry=1 mcp=3`… en alternance dans une même session). Chaque oscillation jetait les 133
  // conversions de schémas des outils locaux et repayait 1,2 à 1,5 s sur le chemin critique du
  // step (`resolveTools` = 1480, 1157, 331 ms aux miss contre 22-78 ms en cache). Les outils
  // locaux ne dépendent PAS de la version MCP : séparer les deux couches fait qu'une
  // reconnexion MCP ne recoûte plus que la poignée d'outils MCP.
  const localKey = [
    "v1",
    input.model.providerID,
    input.model.api.id,
    input.agent.name,
    JSON.stringify(input.agent.permission),
    input.securityMode ?? "interactive-tui",
    input.forceWriteTools ? "write" : "read",
    registryVersion,
    strictAllowlist ? [...strictAllowlist].sort().join(",") : "all-tools",
  ].join(":")
  const mcpKey = ["v1-mcp", input.model.providerID, input.model.api.id, mcpVersion].join(":")
  const preparedAt = Date.now()
  const local = yield* ToolCatalog.getPreparedEffect(registry, localKey, Effect.gen(function* () {
    const output: PreparedTool<CatalogValue>[] = []
    for (const item of yield* registry.tools({
      modelID: ModelID.make(input.model.api.id),
      providerID: input.model.providerID,
      agent: input.agent,
      forceWriteTools: input.forceWriteTools,
      securityMode: input.securityMode,
    })) {
      output.push({
        id: item.id,
        description: item.description,
        source: "local",
        value: { source: "local", item, schema: ProviderTransform.schema(input.model, ToolJsonSchema.fromTool(item)) },
      })
    }
    return output
  }))
  const remote = yield* ToolCatalog.getPreparedEffect(registry, mcpKey, Effect.gen(function* () {
    const output: PreparedTool<CatalogValue>[] = []
    // MCP ids are `sanitize(server)_sanitize(tool)`; matching the connected
    // server identities against that prefix is exact, unlike splitting on the
    // first underscore, which a server or tool name containing one breaks.
    const mcpServers = Object.keys(cfg.mcp ?? {})
      .map((name) => MCP.sanitize(name))
      .toSorted((a, b) => b.length - a.length)
    for (const [key, item] of Object.entries(yield* mcp.tools())) {
      if (!item.execute) continue
      const schema = yield* Effect.promise(() => Promise.resolve(asSchema(item.inputSchema).jsonSchema))
      output.push({
        id: key,
        description: item.description ?? "",
        source: "mcp",
        server: mcpServers.find((name) => key.startsWith(`${name}_`)),
        value: { source: "mcp", key, item, schema: ProviderTransform.schema(input.model, schema) },
      })
    }
    return output
  }))
  const prepared = {
    catalog: {
      version: `${localKey}|${mcpKey}`,
      createdAt: Math.max(local.catalog.createdAt, remote.catalog.createdAt),
      tools: [...local.catalog.tools, ...remote.catalog.tools],
    },
    hit: local.hit && remote.hit,
  }
  const baseline = ToolCatalog.selectTools(prepared.catalog, input.query ?? "", {
    enabled: hotPathEnabled && hotPath?.jit_tools === true,
    threshold: hotPath?.tool_threshold,
    maxTools: hotPath?.max_tools,
    always: hotPath?.always_tools,
  })
  const dynamicMode = isLeanAgent(input.agent) ? (hotPath?.lean_dynamic_tools ?? "off") : "off"
  const rules = Permission.merge(input.agent.permission, input.session.permission ?? [])
  const denied = Permission.disabled(prepared.catalog.tools.map((item) => item.id), rules)
  const visibleCatalog = {
    ...prepared.catalog,
    tools: prepared.catalog.tools.filter((item) => !denied.has(item.id) && input.userTools?.[item.id] !== false),
  }
  const searchDenied = Permission.disabled([TOOL_SEARCH_ID], rules).has(TOOL_SEARCH_ID) || input.userTools?.[TOOL_SEARCH_ID] === false
  if (dynamicMode !== "off" && prepared.catalog.tools.some((item) => item.id === TOOL_SEARCH_ID))
    return yield* Effect.fail(new Error(`Reserved tool name collision: ${TOOL_SEARCH_ID}`))
  const phase = derivePhaseCapsule(input.messages).phase
  const environmentState = environmentStateEnabled({
    agentFlag: input.agent.environment_state,
    configFlag: hotPath?.environment_state,
  })
  // The environment ledger joins the lean core only when the config or agent gate
  // is on; otherwise the shipped max_tools cap and selection stay unchanged.
  // A live objective must stay closable: the model needs edit_objective and
  // complete_objective even when tool_search finds nothing, so they are pinned
  // into the core set (and counted in requiredCount) whenever a goal is active,
  // independent of dynamic selection and eviction.
  const codeMode = codeModeEnabled({ flag: flags?.codeMode, config: cfg.experimental?.code_mode })
  const core = leanCoreTools({ phase, environmentState, goalActive: isActiveGoal(input.goalState ?? input.session.goalState), codeMode })
  const configuredMax = hotPath?.max_tools ?? 14
  const sticky = activations.get(input.session.id)
  const requiredCount = new Set([...core, ...(hotPath?.always_tools ?? [])].filter((id) => visibleCatalog.tools.some((item) => item.id === id))).size + 1
  const cap = leanDynamicCapVerdict({ configuredMax, requiredCount })
  // A cap below the mandatory core plus dynamic room is a config mismatch, not a
  // reason to reject the turn. The core is session-dependent (a live objective
  // pins two lifecycle tools, and the memory policy pins five MCP tools that
  // disappear when that server is down), so one cap fits one session's catalog
  // and fails another's. Rejecting here surfaced only as an opaque BadRequest —
  // the handler maps every failure to `BadRequest({})` — which left the affected
  // session permanently unable to send a prompt with no retrievable cause. Raise
  // the effective cap to the minimum and keep the mismatch visible instead.
  const effectiveMax = cap.ok ? configuredMax : cap.minimum
  if (!cap.ok)
    log.warn("lean dynamic tool cap too small; raised to fit the mandatory tools", {
      configuredMax,
      requiredCount,
      minimum: cap.minimum,
      dynamicMode,
      phase,
      core,
      alwaysTools: hotPath?.always_tools ?? [],
    })
  const proposed = ToolCatalog.selectTools(visibleCatalog, input.query ?? "", {
    enabled: dynamicMode !== "off",
    threshold: 0,
    maxTools: Math.max(1, effectiveMax - 1),
    // Most recent activation first: when stickies exceed the free slots the
    // ones the model just asked for must win over stale ones.
    always: [...(hotPath?.always_tools ?? []), ...[...sticky].reverse()],
    core,
    fallback: "core",
    requireCoverage: false,
  })
  const selection = dynamicMode === "enforce" && !searchDenied ? proposed : baseline
  log.info("hot path catalog", {
    version: prepared.catalog.version,
    cacheHit: prepared.hit,
    catalogTools: prepared.catalog.tools.length,
    selectedTools: selection.tools.length,
    selectionMode: selection.mode,
    selectionReason: selection.reason,
    dynamicMode,
    dynamicPhase: phase,
    proposedTools: proposed.tools.length,
    stickyTools: sticky.size,
    durationMs: Date.now() - preparedAt,
  })

  const context = (args: Record<string, unknown>, options: ToolExecutionOptions): Tool.Context => ({
    sessionID: input.session.id,
    abort: options.abortSignal!,
    messageID: input.processor.message.id,
    callID: options.toolCallId,
    extra: {
      model: input.model,
      bypassAgentCheck: input.bypassAgentCheck,
      promptOps: input.promptOps,
      // Code mode capability bridge (NORME-04/05); absent tools are unreachable.
      invokeTools,
    },
    agent: input.agent.name,
    messages: input.messages,
    metadata: (val) =>
      input.processor.updateToolCall(options.toolCallId, (match) => {
        if (!["running", "pending"].includes(match.state.status)) return match
        return {
          ...match,
          state: {
            title: val.title,
            metadata: val.metadata,
            status: "running",
            input: args,
            time: { start: Date.now() },
          },
        }
      }),
    ask: (req) =>
      permission
        .ask({
          ...req,
          sessionID: input.session.id,
          tool: { messageID: input.processor.message.id, callID: options.toolCallId },
          ruleset: Permission.merge(input.agent.permission, input.session.permission ?? []),
        })
        .pipe(Effect.orDie),
  })

  for (const preparedTool of selection.tools) {
    if (preparedTool.value.source !== "local") continue
    const { item, schema } = preparedTool.value
    const wrapped = tool({
      description: item.description,
      inputSchema: jsonSchema(schema),
      execute(args, options) {
        const inputArgs = args as Record<string, unknown>
        return run.promise(
          Effect.gen(function* () {
            const ctx = context(inputArgs, options)
            if (elidedArgument(inputArgs))
              return yield* Effect.fail(
                new Error(
                  `Arguments for ${item.id} are truncated: they end with a context-elision marker instead of the real value. Resend the call with the complete arguments.`,
                ),
              )
            const before: { args: Record<string, unknown>; block?: { reason: string } } = { args: inputArgs }
            yield* plugin.trigger(
              "tool.execute.before",
              { tool: item.id, sessionID: ctx.sessionID, callID: ctx.callID },
              before,
            )
            if (before.block)
              return yield* Effect.fail(
                new Error(
                  `Blocked by plugin before ${item.id}: ${before.block.reason}. Do not retry without addressing the reason.`,
                ),
              )
            const lastUser = input.messages
              .toReversed()
              .flatMap((message) =>
                message.info.role === "user" ? message.parts.flatMap((part) => (part.type === "text" ? [part.text] : [])) : [],
              )
              .join("\n")
              .slice(0, 4_000)
            // The hook above can only rewrite args — it cannot refuse a call. The
            // systematic Jev guard therefore runs here, after the trigger, on every
            // local tool call, and is the only place a denial is enacted.
            //
            // Built from `FetchHttpClient` rather than the ambient
            // `HttpClient.HttpClient`, for the same reason as the skill selector in
            // `session/system.ts`: the Jev calls happen inside a tool call, so the
            // transport must be one the Jev layer owns and bounds (see `./jev/decide`)
            // instead of whatever middleware the surrounding context carries. It also
            // removes the silent skip this used to have when the ambient client was
            // absent — `serviceOption` returned none and every guard/relevance/intake
            // hook quietly did nothing.
            const http = yield* HttpClient.HttpClient.pipe(Effect.provide(FetchHttpClient.layer))
            const jev = cfg.jev
            const jevShadow = jev?.shadow === true
            const guarded =
              http && jev?.guard?.enabled === true
                ? yield* JevHooks.guard(http, jev, {
                    sessionID: ctx.sessionID,
                    tool: item.id,
                    args: inputArgs,
                    lastUser,
                  })
                : undefined
            // A memoised verdict costs no round-trip, and that saving is only
            // measurable if the hit is visible — including when it allows the call.
            // It gets its own log because the block below enacts the denial path and
            // must never be entered for an `allow`.
            if (guarded?.decision === "allow" && guarded.cached)
              log.info("jev guard memoised", { sessionID: ctx.sessionID, tool: item.id })
            if (guarded && guarded.decision !== "allow") {
              log.info("jev guard decision", {
                sessionID: ctx.sessionID,
                tool: item.id,
                decision: guarded.decision,
                reason: guarded.reason,
                shadow: jevShadow,
                cached: guarded.cached,
              })
              if (!jevShadow) {
                if (guarded.decision === "deny")
                  return yield* Effect.fail(
                    new Error(
                      `JEV refused ${item.id}: ${guarded.reason}. Do not retry this call; tell the user what was refused and why.`,
                    ),
                  )
                // `ask` is not a silent block: it routes through the real permission
                // channel, so the user sees the call, Jev's reason, and can allow it.
                yield* ctx.ask({
                  permission: item.id,
                  patterns: [JSON.stringify(inputArgs).slice(0, 512)],
                  metadata: { jev: guarded.reason },
                  always: [],
                })
              }
            }
            // Context allocation runs before the call. A target whose slot is still
            // provably valid is answered from the ledger, so the repeat costs no tool
            // round-trip and adds no second copy to the context. The gate is
            // deterministic: it fires only for a read-only target, never suppresses a
            // call that can mutate, and leaves `read` to its own digest-level ledger.
            // One step, one observation per target: a read-only call repeated within
            // a single step coalesces into the first one instead of paying a second
            // round-trip and adding a second copy of the same bytes.
            // H1: several SDK steps now share one assistant message, so the message
            // id no longer identifies a step. Key the claim on the turn id plus the
            // number of messages the provider saw for this step: it strictly grows
            // between the steps of a turn and is identical for the parallel calls of
            // one step.
            const nested = isCodeModeNested(options)
            const stepKey = nested
              ? `${input.processor.message.id}:run-code:${options.toolCallId}`
              : `${input.processor.message.id}:${options.messages.length}`
            if (!nested && ContextLedger.coalesces(ctx.sessionID, stepKey, { tool: item.id, args: inputArgs })) {
              log.info("read-only call coalesced", {
                sessionID: ctx.sessionID,
                messageID: input.processor.message.id,
                tool: item.id,
              })
              return {
                title: `${item.id} (coalesced in this step)`,
                metadata: { coalesced: true },
                output: ContextLedger.coalescedNotice({ tool: item.id, args: inputArgs }),
                attachments: [],
                content: [],
              }
            }
            const step = nested ? undefined : ContextLedger.note(ctx.sessionID, { tool: item.id, args: inputArgs })
            const presence = nested ? undefined : ContextLedger.presenceFor(ctx.sessionID, { tool: item.id, args: inputArgs })
            if (presence && !jevShadow) {
              log.info("context presence", {
                sessionID: ctx.sessionID,
                tool: item.id,
                target: presence.slot.target,
                step: presence.slot.step,
                calls: presence.slot.calls,
              })
              return {
                title: `${item.id} (already in context)`,
                metadata: { presence: true, target: presence.slot.target, step: presence.slot.step },
                output: presence.notice,
                attachments: [],
                content: [],
              }
            }
            // Jev is consulted only for what bytes cannot settle: a read-only call
            // that looks like a near repeat of something already held.
            const related = nested ? [] : ContextLedger.related(ctx.sessionID, { tool: item.id, args: inputArgs })
            const judged =
              !nested && http && jev?.relevance?.enabled === true && related.length > 0 && ContextLedger.classify(item.id, inputArgs).readOnly
                ? yield* JevHooks.relevance(http, jev, {
                    sessionID: ctx.sessionID,
                    tool: item.id,
                    args: inputArgs,
                    observed: ContextLedger.surface(ctx.sessionID),
                    request: lastUser,
                  })
                : undefined
            const anchor = related[0]
            if (judged) {
              log.info("jev relevance decision", {
                sessionID: ctx.sessionID,
                tool: item.id,
                verdict: judged.verdict,
                probability: judged.probability,
                cached: judged.cached,
                shadow: jevShadow,
              })
              if (judged.verdict === "redundant" && anchor && !jevShadow)
                return {
                  title: `${item.id} (already in context)`,
                  metadata: { presence: true, target: anchor.target, probability: judged.probability },
                  output: ContextLedger.redundantNotice(anchor, judged.reason),
                  attachments: [],
                  content: [],
                }
            }
            const result = yield* item.execute(inputArgs, ctx)
            // Retain the raw bytes before the intake filter prunes blocks: the model
            // sees the filtered text, the ledger keeps what was cut, so a pruned span
            // is recoverable instead of needing the tool run again.
            if (!nested) ContextLedger.setRawRetention(jev?.intake?.enabled === true)
            // The slot is refreshed in place, never appended: one canonical entry per
            // target is what the prompt capsule renders back to the model. A bridged
            // call never claims a slot: the model did not see its output.
            if (!nested && step !== undefined)
              ContextLedger.observe(ctx.sessionID, {
                tool: item.id,
                args: inputArgs,
                step,
                at: Date.now(),
                truth: "observed",
                output: result.output,
              })
            activations.promote(input.session.id, item.id)
            const progress = Progress.progressFor(ctx.sessionID).status()
            const plan = JevState.currentPlan(ctx.sessionID)
            const screening = nested
              ? undefined
              : http &&
              jev !== undefined &&
              (jev.guard?.enabled === true ||
                jev.review?.enabled === true ||
                jev.untrusted?.enabled === true ||
                jev.next_action?.enabled === true ||
                jev.intake?.enabled === true)
                ? yield* JevHooks.post(http, jev, {
                    sessionID: ctx.sessionID,
                    tool: item.id,
                    args: inputArgs,
                    output: result.output,
                    intent: [input.goalState?.goal, lastUser]
                      .filter((value): value is string => value !== undefined && value !== "")
                      .join("\n"),
                    nextAction: {
                      verdict: progress.last?.verdict,
                      stagnant: progress.stagnant,
                      steps: plan?.steps,
                      goal: input.goalState?.goal,
                      observed: ContextLedger.surface(ctx.sessionID)
                        .map((entry) => `- ${entry.tool} ${entry.target} (step ${entry.step})`)
                        .join("\n"),
                    },
                  })
                : undefined
            const annotations = [
              judged && judged.verdict !== "useful" ? JevRelevance.render(judged) : undefined,
              screening?.annotation,
            ].filter((line): line is string => line !== undefined)
            const injected = screening?.kept !== undefined && !jevShadow ? screening.kept : result.output
            if (screening?.kept !== undefined)
              log.info("jev intake decision", {
                sessionID: ctx.sessionID,
                tool: item.id,
                before: result.output.length,
                after: injected.length,
                shadow: jevShadow,
              })
            const output = {
              ...result,
              output: annotations.length > 0 && !jevShadow ? `${injected}\n\n${annotations.join("\n")}` : injected,
              attachments: result.attachments?.map((attachment) => ({
                ...attachment,
                id: PartID.ascending(),
                sessionID: ctx.sessionID,
                messageID: input.processor.message.id,
              })),
            }
            yield* plugin.trigger(
              "tool.execute.after",
              { tool: item.id, sessionID: ctx.sessionID, callID: ctx.callID, args: inputArgs },
              output,
            )
            if (options.abortSignal?.aborted) {
              yield* input.processor.completeToolCall(options.toolCallId, output)
            }
            return output
          }),
        )
      },
    })
    if (safeParallelLocal.has(item.id)) ToolExecutionMetadata.set(wrapped, { readOnlyHint: true })
    tools[item.id] = wrapped
  }

  for (const preparedTool of selection.tools) {
    if (preparedTool.value.source !== "mcp") continue
    const { key, item, schema } = preparedTool.value
    const execute = item.execute
    if (!execute) continue

    const wrapped: AITool = {
      ...item,
      inputSchema: jsonSchema(schema),
      execute: (args, opts) =>
      run.promise(
        Effect.gen(function* () {
          const ctx = context(args, opts)
          if (elidedArgument(args))
            return yield* Effect.fail(
              new Error(
                `Arguments for ${key} are truncated: they end with a context-elision marker instead of the real value. Resend the call with the complete arguments.`,
              ),
            )
          yield* plugin.trigger(
            "tool.execute.before",
            { tool: key, sessionID: ctx.sessionID, callID: opts.toolCallId },
            { args },
          )
          const startedAt = Date.now()
          const relevant = Environment.isEnvironmentTool(key, args)
          const scope = Environment.inferScope(args, key)
          const tracked = environmentState && relevant
          const decision = tracked
            ? Progress.progressFor(input.session.id).guard({ name: key, args })
            : ({ kind: "allow", repeats: 0 } as const)
          if (decision.kind === "block") {
            return {
              title: `Blocked repeated action: ${key}`,
              metadata: { environmentState: "blocked" },
              output: decision.message ?? "Repeated action blocked.",
              attachments: [],
              content: [],
            }
          }
          const outcome = yield* Effect.gen(function* () {
            yield* ctx.ask({ permission: key, metadata: {}, patterns: ["*"], always: ["*"] })
            return yield* Effect.promise(() => execute(args, opts))
          }).pipe(
            Effect.withSpan("Tool.execute", {
              attributes: {
                "tool.name": key,
                "tool.call_id": opts.toolCallId,
                "session.id": ctx.sessionID,
                "message.id": input.processor.message.id,
              },
            }),
            Effect.exit,
          )
          if (Exit.isFailure(outcome)) {
            // The action may or may not have reached its target: record an
            // unknown outcome instead of letting the model assume it failed.
            const unknown = Environment.recordUnknownOutcome(Environment.ledgerFor(input.session.id), {
              name: key,
              args,
              at: startedAt,
              relevant,
              cause: Cause.pretty(outcome.cause),
            })
            if (tracked) {
              Progress.progressFor(input.session.id).observe({
                name: key,
                args,
                scope,
                truth: unknown.truth,
                summary: unknown.summary,
                at: unknown.at,
              })
            }
            return yield* Effect.failCause(outcome.cause)
          }
          const result: Awaited<ReturnType<NonNullable<typeof execute>>> = outcome.value
          activations.promote(input.session.id, key)
          yield* plugin.trigger(
            "tool.execute.after",
            { tool: key, sessionID: ctx.sessionID, callID: opts.toolCallId, args },
            result,
          )

          const textParts: string[] = []
          const attachments: Omit<MessageV2.FilePart, "id" | "sessionID" | "messageID">[] = []
          for (const contentItem of result.content) {
            if (contentItem.type === "text") textParts.push(contentItem.text)
            else if (contentItem.type === "image") {
              attachments.push({
                type: "file",
                mime: contentItem.mimeType,
                url: `data:${contentItem.mimeType};base64,${contentItem.data}`,
              })
            } else if (contentItem.type === "resource") {
              const { resource } = contentItem
              if (resource.text) textParts.push(resource.text)
              if (resource.blob) {
                attachments.push({
                  type: "file",
                  mime: resource.mimeType ?? "application/octet-stream",
                  url: `data:${resource.mimeType ?? "application/octet-stream"};base64,${resource.blob}`,
                  filename: resource.uri,
                })
              }
            }
          }

          const truncated = yield* truncate.output(textParts.join("\n\n"), {}, input.agent)
          const metadata = {
            ...result.metadata,
            truncated: truncated.truncated,
            ...(truncated.truncated && { outputPath: truncated.outputPath }),
          }

          const output = {
            title: "",
            metadata,
            output: truncated.content,
            attachments: attachments.map((attachment) => ({
              ...attachment,
              id: PartID.ascending(),
              sessionID: ctx.sessionID,
              messageID: input.processor.message.id,
            })),
            content: result.content,
          }
          const observation = Environment.recordToolResult(Environment.ledgerFor(input.session.id), {
            name: key,
            args,
            at: startedAt,
            relevant,
            attachmentCount: attachments.length,
            result,
          })
          if (tracked) {
            Progress.progressFor(input.session.id).observe({
              name: key,
              args,
              scope,
              truth: observation.truth,
              summary: observation.summary,
              at: observation.at,
            })
          }
          if (opts.abortSignal?.aborted) {
            yield* input.processor.completeToolCall(opts.toolCallId, output)
          }
          return output
        }),
      ),
    }
    // MCP annotations are protocol hints from an untrusted server. Keep them
    // serialized until a server-level trust policy is explicitly configured.
    ToolExecutionMetadata.set(wrapped, { destructiveHint: true })
    tools[key] = wrapped
  }

  // Code mode capability bridge (NORME-04/05). The sandbox may call exactly the
  // tools this step made visible, minus run_code itself (no recursion). It is built
  // before tool_search is added: that meta tool is reached by the model directly,
  // never from sandbox code. Each call re-enters the same wrapped AI-SDK tool, so
  // schema validation, permission asks, plugin hooks and truncation behave as a
  // direct call; the nested marker makes the wrapper skip context dedup (see
  // isCodeModeNested) so the program always receives real I/O.
  let nestedCallSeq = 0
  const runToken = crypto.randomUUID().slice(0, 8)
  const invokeTools: CodeModeInvoker = {
    get ids() {
      return Object.keys(tools).filter((id) => id !== "run_code")
    },
    call: async (id, args, abort) => {
      if (id === "run_code") throw new Error("run_code cannot call itself")
      const entry = tools[id]
      if (!entry || typeof entry.execute !== "function") {
        throw new Error(`Unknown tool "${id}". Use tools.list() to see the reachable tools.`)
      }
      nestedCallSeq += 1
      const execute = entry.execute as unknown as (
        args: Record<string, unknown>,
        options: ToolExecutionOptions,
      ) => Promise<unknown>
      const result = await execute(args as Record<string, unknown>, {
        // Unique per call: two parallel run_code runs of one step must not collide
        // on the synthetic call id used by plugin hooks and permission requests.
        toolCallId: `${input.processor.message.id}:run-code:${runToken}:${nestedCallSeq}`,
        messages: input.messages,
        abortSignal: abort,
        experimental_context: { codeModeNested: true },
      } as unknown as ToolExecutionOptions)
      const raw = typeof result === "string" ? result : (result as { output?: unknown }).output
      const output = typeof raw === "string" ? raw : JSON.stringify(raw ?? "")
      const attachments =
        typeof result === "string" ? undefined : (result as { attachments?: NestedAttachment[] }).attachments
      return { output, attachments }
    },
  }

  if (dynamicMode === "enforce" && !searchDenied) {
    tools[TOOL_SEARCH_ID] = tool({
      description:
        "Reach a tool the lean catalog did not expose. mode=search (default) finds one by natural language, mode=browse lists the authorized catalog when search misses, mode=activate loads exact tool ids. Activation applies to the next model step. Do not search for optional workflow, todo, or reporting tools.",
      inputSchema: jsonSchema({
        type: "object",
        additionalProperties: false,
        properties: {
          mode: { type: "string", enum: ["search", "browse", "activate"], default: "search" },
          query: { type: "string", minLength: 2, maxLength: 500 },
          ids: { type: "array", items: { type: "string" }, maxItems: 8 },
          source: { type: "string", enum: ["local", "mcp"] },
          server: { type: "string" },
          cursor: { type: "string" },
          limit: { type: "integer", minimum: 1, maximum: 8, default: 5 },
        },
      }),
      execute(args) {
        return run.promise(
          Effect.gen(function* () {
            const value = args as {
              mode?: "search" | "browse" | "activate"
              query?: string
              ids?: string[]
              source?: "local" | "mcp"
              server?: string
              cursor?: string
              limit?: number
            }
            const limit = Math.max(1, Math.min(8, value.limit ?? 5))
            const current = new Set(selection.tools.map((item) => item.id))
            // Dynamic slots the next selection can actually expose: the cap minus
            // the mandatory core and the tool_search slot, minus what sticky
            // activations already occupy. Anything past this budget is reported,
            // never promised, because selectTools slices sticky ids to the same
            // free-slot count.
            const slots = Math.max(0, configuredMax - requiredCount - activations.get(input.session.id).size)
            const reserve = (candidates: { id: string; match?: string }[], prefix: Record<string, unknown>[] = []) => {
              let slotsLeft = slots
              const reserved = candidates.map((entry) => {
                if (slotsLeft <= 0) return { id: entry.id, state: "capacity_exceeded" as const, match: entry.match }
                slotsLeft--
                return { id: entry.id, state: "reserved" as const, match: entry.match }
              })
              const ids = reserved.flatMap((result) => (result.state === "reserved" ? [result.id] : []))
              // Sticky activations are the model's only escape hatch to reach MCP
              // tools when mandatory tools saturate the cap, so grant headroom
              // above the cap instead of silently evicting the activations.
              if (ids.length > 0)
                activations.activate(input.session.id, ids, Date.now(), configuredMax + ids.length, hotPath?.activation_ttl_ms)
              return {
                title: "Tools activated",
                metadata: { mode: value.mode ?? "search", activated: ids },
                output: JSON.stringify({
                  activated: ids,
                  results: [...prefix, ...reserved],
                  available: "next-model-step",
                  capacity: { max: configuredMax, mandatory: requiredCount, dynamic: Math.max(0, configuredMax - requiredCount) },
                }),
              }
            }

            if (value.mode === "browse") {
              const page = ToolCatalog.browse(visibleCatalog, {
                source: value.source,
                server: value.server,
                cursor: value.cursor,
                limit,
              })
              return {
                title: "Tool catalog page",
                metadata: { mode: "browse", total: page.total },
                output: JSON.stringify({
                  mode: "browse",
                  total: page.total,
                  tools: page.tools.map((item) => ({
                    id: item.id,
                    description: item.description,
                    state: current.has(item.id) ? "already_available" : "available",
                  })),
                  next_cursor: page.nextCursor,
                }),
              }
            }

            if (value.mode === "activate") {
              const requested = (value.ids ?? []).map((id) => id.trim()).filter(Boolean).slice(0, limit)
              const pending: { id: string; match?: string }[] = []
              const unresolved = requested.flatMap<Record<string, unknown>>((id) => {
                if (id === TOOL_SEARCH_ID || current.has(id)) return [{ id, state: "already_available" }]
                const resolved = ToolCatalog.resolveExact(visibleCatalog, id)
                if (!resolved) return [{ id, state: "not_available" }]
                if ("ambiguous" in resolved)
                  return [{ id, state: "ambiguous", candidates: resolved.ambiguous.map((item) => item.id) }]
                pending.push({ id: resolved.tool.id, match: resolved.match })
                return []
              })
              return reserve(pending, unresolved)
            }

            let matches = ToolCatalog.rankMatches(
              visibleCatalog,
              (value.query ?? "").slice(0, 500),
              Math.min(32, limit + current.size),
            )
              .filter((match) => match.tool.id !== TOOL_SEARCH_ID)
              .slice(0, limit)
            // Jev decides which candidates tool_search actually surfaces — the
            // same judgement the skill catalogue uses, through the same provider.
            // Off, keyless or unreachable, the lexical ranking above stands
            // unchanged (see JevTools.select). An empty decision is honoured: the
            // request may genuinely need no extra tool.
            if (cfg.jev?.tools?.enabled === true && matches.length > 0) {
              // Transport owned by the Jev layer, as everywhere else it is called:
              // bounded by `./jev/decide`, and never the ambient client.
              const jevHttp = yield* HttpClient.HttpClient.pipe(Effect.provide(FetchHttpClient.layer))
              {
                const choose = yield* JevTools.select(jevHttp, cfg.jev, {
                  query: (value.query ?? "").slice(0, 500),
                  tools: matches.map((match) => ({ id: match.tool.id, description: match.tool.description })),
                  threshold: cfg.jev.tools.threshold,
                  timeoutMs: cfg.jev.tools.timeout_ms,
                }).pipe(Effect.catch(() => Effect.succeed(undefined)))
                if (choose) {
                  const keep = new Set(choose)
                  matches = matches.filter((match) => keep.has(match.tool.id))
                }
              }
            }
            return reserve(
              matches.flatMap((match) => (current.has(match.tool.id) ? [] : [{ id: match.tool.id, match: match.reason }])),
              matches.flatMap<Record<string, unknown>>((match) =>
                current.has(match.tool.id) ? [{ id: match.tool.id, state: "already_available", match: match.reason }] : [],
              ),
            )
          }),
        )
      },
    })
  }

  return tools
})

export * as SessionTools from "./tools"
