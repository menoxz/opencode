import { Provider } from "@/provider/provider"
import { serviceUse } from "@opencode-ai/core/effect/service-use"
import * as Log from "@opencode-ai/core/util/log"
import { Context, Duration, Effect, Layer } from "effect"
import * as Stream from "effect/Stream"
import { stepCountIs, streamText, wrapLanguageModel, type ModelMessage, type Tool } from "ai"
import type { LLMEvent } from "@opencode-ai/llm"
import { LLMClient, RequestExecutor, WebSocketExecutor } from "@opencode-ai/llm/route"
import type { LLMClientService } from "@opencode-ai/llm/route"
import { GitLabWorkflowLanguageModel } from "gitlab-ai-provider"
import { ProviderTransform } from "@/provider/transform"
import { Config } from "@/config/config"
import { SessionContextRollout } from "./context-rollout"
import type { Agent } from "@/agent/agent"
import type { MessageV2 } from "./message-v2"
import { Plugin } from "@/plugin"
import { Permission } from "@/permission"
import { PermissionID } from "@/permission/schema"
import { Bus } from "@/bus"
import { Wildcard } from "@/util/wildcard"
import { SessionID } from "@/session/schema"
import { Auth } from "@/auth"
import { EffectBridge } from "@/effect/bridge"
import { RuntimeFlags } from "@/effect/runtime-flags"
import * as Option from "effect/Option"
import * as OtelTracer from "@effect/opentelemetry/Tracer"
import { LLMAISDK } from "./llm/ai-sdk"
import { LLMNativeRuntime } from "./llm/native-runtime"
import { LLMRequestPrep } from "./llm/request"
import { ContextFile } from "@/session/context-file"
import { WorkingState } from "./working-state"
import { Session } from "./session"
import { Todo } from "./todo"
import { CachePrefix } from "./llm/cache-prefix"
import { CachePrefixAdapters } from "./llm/cache-prefix-adapters"
import { batchNudge, previousTurnToolCalls, stripLoopNudge } from "./loop-counter"
import { InstanceState } from "@/effect/instance-state"
import { createHash } from "crypto"

const log = Log.create({ service: "llm" })
export const OUTPUT_TOKEN_MAX = ProviderTransform.OUTPUT_TOKEN_MAX
/**
 * H1: bounded ceiling for the SDK's native multi-step continuation. The `ai` SDK
 * defaults to a single step (`stopWhen = stepCountIs(1)`), so a turn with N tool
 * rounds reopens one orchestrated `streamText` per round. Passing a bound > 1 lets
 * the SDK chain the rounds inside one provider invocation; keep it finite so a
 * runaway tool loop still terminates.
 */
export const DEFAULT_MAX_PROVIDER_STEPS = 8

/**
 * H8: suggested bound (ms) for the stream idle watchdog. The watchdog is OFF by
 * default — opt in with OPENCODE_EXPERIMENTAL_STREAM_TIMEOUT_MS. Armed by
 * default it cannot tell a stalled provider from a harness waiting on the
 * operator: a `question` tool call is itself a stream event, so the answer time
 * that follows is an ordinary inter-chunk gap. Measured here as a healthy turn
 * killed by `stream produced no event within 300000ms` while the operator was
 * answering. OPENCODE_DISABLE_STREAM_TIMEOUT stays an absolute kill switch.
 */
export const DEFAULT_STREAM_IDLE_TIMEOUT_MS = 300_000

/** Raised when a provider accepts the request but then stalls: the stream watchdog fires. */
class StreamTimeoutError extends Error {
  readonly _tag = "StreamTimeoutError"
  constructor(readonly timeoutMs: number) {
    super(`stream produced no event within ${timeoutMs}ms`)
    this.name = "StreamTimeoutError"
  }
}

const elapsed = (started: number) => Date.now() - started
/**
 * Empreinte du prompt système, tronquée. Le fournisseur facture au tarif plein tout ce qui précède
 * la première différence : quand un step redevient « froid » (mesuré le 2026-11-16 : 193 821 tokens
 * frais contre ~1 500 habituellement), il faut savoir si c'est le prompt système qui a bougé — et
 * sans empreinte dans le journal, on ne peut que le supposer. Coût : un sha1 sur ~20 000
 * caractères, sans effet mesurable sur la préparation.
 */
const hashOf = (value: string) => createHash("sha1").update(value).digest("hex").slice(0, 12)
const errorDetails = (error: unknown) => {
  if (error instanceof Error) return { name: error.name, message: error.message }
  return { message: String(error) }
}

export type StreamInput = {
  user: MessageV2.User
  sessionID: string
  parentSessionID?: string
  model: Provider.Model
  agent: Agent.Info
  permission?: Permission.Ruleset
  system: string[]
  messages: ModelMessage[]
  small?: boolean
  tools: Record<string, Tool>
  retries?: number
  toolChoice?: "auto" | "required" | "none"
  /** First step of a session turn — lifts the output token cap so the model can reason freely. */
  firstStep?: boolean
  /**
   * Tokens déjà occupés par le prompt. Transmis tel quel à `LLMRequestPrep.prepare` (qui reçoit
   * `...input`), il borne `max_tokens` par la place réellement libre au lieu de la borne pire-cas.
   */
  promptTokens?: number
  /** Compaction uses a synthetic parent; retain the real request's state anchor. */
  workingStateUserID?: string
  /**
   * H7: the turn already carries the canonical `<task-contract>`, so the
   * `<working-state>` card must not re-render Goal/DoD. Undefined keeps the card's
   * legacy behaviour (render the contract), so non-turn callers are unaffected.
   */
  includeContract?: boolean
  /**
   * H1: upper bound on the SDK's native multi-step continuation within this one
   * orchestrated `streamText` call, so N tool rounds are chained by the SDK instead
   * of reopening a provider invocation per round. Undefined falls back to
   * DEFAULT_MAX_PROVIDER_STEPS; always clamped to >= 1 (the SDK default).
   */
  maxSteps?: number
  /**
   * Steering prompts written while this turn is already running. The turn's message list is
   * materialised once, and the SDK chains the following tool rounds inside this same provider
   * invocation, so the outer turn loop cannot carry a steer that arrives mid-turn: it would wait
   * for the run to settle and then open a turn of its own. `prepareStep` asks this callback at
   * every step boundary instead, and appends what it returns. Undefined for callers that have no
   * session to re-read (compaction, subtasks, one-shot calls).
   */
  steer?: () => ModelMessage[]
}

export type StreamRequest = StreamInput & {
  abort: AbortSignal
}

export interface Interface {
  readonly stream: (input: StreamInput) => Stream.Stream<LLMEvent, unknown>
}

export class Service extends Context.Service<Service, Interface>()("@opencode/LLM") {}

export const use = serviceUse(Service)

const live: Layer.Layer<
  Service,
  never,
  | Auth.Service
  | Config.Service
  | Provider.Service
  | Plugin.Service
  | Permission.Service
  | LLMClientService
  | RuntimeFlags.Service
  | Session.Service
  | Todo.Service
> = Layer.effect(
  Service,
  Effect.gen(function* () {
    const auth = yield* Auth.Service
    const config = yield* Config.Service
    const provider = yield* Provider.Service
    const plugin = yield* Plugin.Service
    const perm = yield* Permission.Service
    const llmClient = yield* LLMClient.Service
    const flags = yield* RuntimeFlags.Service
    const sessions = yield* Session.Service
    const todos = yield* Todo.Service
    const prefixState = yield* InstanceState.make(() =>
      Effect.gen(function* () {
        const diagnostics = CachePrefix.create()
        const unsubscribe = Bus.subscribe(Session.Event.Deleted, (event) =>
          diagnostics.forget(event.properties.info.id),
        )
        yield* Effect.addFinalizer(() =>
          Effect.sync(() => {
            unsubscribe()
            diagnostics.dispose()
          }),
        )
        return diagnostics
      }),
    )

    const run = Effect.fn("LLM.run")(function* (input: StreamRequest) {
      const runStarted = Date.now()
      const prefix = yield* InstanceState.get(prefixState)
      const observe: CachePrefixAdapters.Observer | undefined = prefix.enabled()
        ? (boundary, payload) => {
            const summary = prefix.observe(input.sessionID, boundary, payload)
            if (summary) log.info("cache prefix comparison", { sessionID: input.sessionID, ...summary })
          }
        : undefined
      const l = log
        .clone()
        .tag("providerID", input.model.providerID)
        .tag("modelID", input.model.id)
        .tag("session.id", input.sessionID)
        .tag("small", (input.small ?? false).toString())
        .tag("agent", input.agent.name)
        .tag("mode", input.agent.mode)
      l.info("stream", {
        modelID: input.model.id,
        providerID: input.model.providerID,
      })

      const resolutionStarted = Date.now()
      const [language, cfg, item, info] = yield* Effect.all(
        [
          provider.getLanguage(input.model),
          config.get(),
          provider.getProvider(input.model.providerID),
          auth.get(input.model.providerID),
        ],
        { concurrency: "unbounded" },
      )
      l.info("provider/auth/config resolved", {
        duration: elapsed(resolutionStarted),
        providerID: input.model.providerID,
        modelID: input.model.id,
      })

      const isWorkflow = language instanceof GitLabWorkflowLanguageModel
      const prepStarted = Date.now()
      const prepared = yield* LLMRequestPrep.prepare({
        ...input,
        workingState: yield* WorkingState.current(
          input.sessionID,
          input.workingStateUserID ?? input.user.id,
          SessionContextRollout.resolve(yield* config.get()).goalDod !== "off",
          input.includeContract !== false,
        ).pipe(
          Effect.provideService(Session.Service, sessions),
          Effect.provideService(Todo.Service, todos),
        ),
        provider: item,
        auth: info,
        plugin,
        flags,
        isWorkflow,
      })
      l.info("request prepared", {
        duration: elapsed(prepStarted),
        messages: prepared.messages.length,
        tools: Object.keys(prepared.tools).length,
        activeTools: Object.keys(prepared.tools).filter((x) => x !== "invalid").length,
        maxRetries: input.retries ?? 0,
        maxOutputTokens: prepared.params.maxOutputTokens,
        // Attribue un step « froid » : même empreinte = le préfixe n'a pas bougé côté harnais, donc
        // la refacturation vient du fournisseur (expiration de cache) ; empreinte différente = c'est
        // nous qui avons cassé le préfixe, et le bloc fautif est dans le prompt système.
        systemHash: hashOf(prepared.system.join("\n")),
        systemChars: prepared.system.join("\n").length,
      })

      // Point de réunion du contexte : le payload assemblé (system + messages
      // + tools) est écrit tel quel dans OPENCODE_CONTEXT_FILE à chaque tour
      // (si défini), sans troncature.
      ContextFile.writeContextSnapshot({
        sessionID: input.sessionID,
        agent: input.agent.name,
        model: `${input.model.providerID}/${input.model.id}`,
        system: prepared.system,
        messages: prepared.messages,
        tools: prepared.tools,
      })

      // Wire up toolExecutor for DWS workflow models so that tool calls
      // from the workflow service are executed via opencode's tool system
      // and results sent back over the WebSocket.
      if (language instanceof GitLabWorkflowLanguageModel) {
        const workflowModel = language as GitLabWorkflowLanguageModel & {
          sessionID?: string
          sessionPreapprovedTools?: string[]
          approvalHandler?: (approvalTools: { name: string; args: string }[]) => Promise<{ approved: boolean }>
        }
        workflowModel.sessionID = input.sessionID
        workflowModel.systemPrompt = prepared.system.join("\n")
        workflowModel.toolExecutor = async (toolName, argsJson, _requestID) => {
          const t = prepared.tools[toolName]
          if (!t || !t.execute) {
            return { result: "", error: `Unknown tool: ${toolName}` }
          }
          try {
            const result = await t.execute!(JSON.parse(argsJson), {
              toolCallId: _requestID,
              messages: input.messages,
              abortSignal: input.abort,
            })
            const output = typeof result === "string" ? result : (result?.output ?? JSON.stringify(result))
            return {
              result: output,
              metadata: typeof result === "object" ? result?.metadata : undefined,
              title: typeof result === "object" ? result?.title : undefined,
            }
          } catch (e: any) {
            return { result: "", error: e.message ?? String(e) }
          }
        }

        const ruleset = Permission.merge(input.agent.permission ?? [], input.permission ?? [])
        workflowModel.sessionPreapprovedTools = Object.keys(prepared.tools).filter((name) => {
          const match = ruleset.findLast((rule) => Wildcard.match(name, rule.permission))
          return !match || match.action !== "ask"
        })

        const bridge = yield* EffectBridge.make()
        const approvedToolsForSession = new Set<string>()
        workflowModel.approvalHandler = bridge.bind(async (approvalTools) => {
          const uniqueNames = [...new Set(approvalTools.map((t: { name: string }) => t.name))] as string[]
          // Auto-approve tools that were already approved in this session
          // (prevents infinite approval loops for server-side MCP tools)
          if (uniqueNames.every((name) => approvedToolsForSession.has(name))) {
            return { approved: true }
          }

          const id = PermissionID.ascending()
          let unsub: (() => void) | undefined
          try {
            unsub = Bus.subscribe(Permission.Event.Replied, (evt) => {
              if (evt.properties.requestID === id) void evt.properties.reply
            })
            const toolPatterns = approvalTools.map((t: { name: string; args: string }) => {
              try {
                const parsed = JSON.parse(t.args) as Record<string, unknown>
                const title = (parsed?.title ?? parsed?.name ?? "") as string
                return title ? `${t.name}: ${title}` : t.name
              } catch {
                return t.name
              }
            })
            const uniquePatterns = [...new Set(toolPatterns)] as string[]
            await bridge.promise(
              perm.ask({
                id,
                sessionID: SessionID.make(input.sessionID),
                permission: "workflow_tool_approval",
                patterns: uniquePatterns,
                metadata: { tools: approvalTools },
                always: uniquePatterns,
                ruleset: [],
              }),
            )
            for (const name of uniqueNames) approvedToolsForSession.add(name)
            workflowModel.sessionPreapprovedTools = [...(workflowModel.sessionPreapprovedTools ?? []), ...uniqueNames]
            return { approved: true }
          } catch {
            return { approved: false }
          } finally {
            unsub?.()
          }
        })
      }

      const tracer = cfg.experimental?.openTelemetry
        ? Option.getOrUndefined(yield* Effect.serviceOption(OtelTracer.OtelTracer))
        : undefined
      const telemetryTracer = tracer
        ? new Proxy(tracer, {
            get(target, prop, receiver) {
              if (prop !== "startSpan") return Reflect.get(target, prop, receiver)
              return (...args: Parameters<typeof target.startSpan>) => {
                const span = target.startSpan(...args)
                span.setAttribute("session.id", input.sessionID)
                return span
              }
            },
          })
        : undefined

      // Runtime seam: native is an opt-in adapter over @opencode-ai/llm. It
      // either returns a ready LLMEvent stream or a concrete fallback reason.
      if (flags.experimentalNativeLlm) {
        const nativeStarted = Date.now()
        const native = LLMNativeRuntime.stream({
          model: input.model,
          provider: item,
          auth: info,
          llmClient,
          messages: prepared.messages,
          tools: prepared.tools,
          toolChoice: input.toolChoice,
          temperature: prepared.params.temperature,
          topP: prepared.params.topP,
          topK: prepared.params.topK,
          maxOutputTokens: prepared.params.maxOutputTokens,
          providerOptions: prepared.params.options,
          headers: prepared.headers,
          abort: input.abort,
          observePrefix: observe,
        })
        l.info("native runtime evaluated", {
          duration: elapsed(nativeStarted),
          status: native.type,
          reason: native.type === "unsupported" ? native.reason : undefined,
        })
        if (native.type === "supported") {
          yield* Effect.logInfo("llm runtime selected").pipe(
            Effect.annotateLogs({
              "llm.runtime": "native",
              "llm.provider": input.model.providerID,
              "llm.model": input.model.id,
            }),
          )
          return {
            type: "native" as const,
            stream: native.stream,
          }
        }
        yield* Effect.logInfo("llm runtime selected").pipe(
          Effect.annotateLogs({
            "llm.runtime": "ai-sdk",
            "llm.provider": input.model.providerID,
            "llm.model": input.model.id,
            "llm.native_unsupported_reason": native.reason,
          }),
        )
        l.info("native runtime unavailable; falling back to ai-sdk", { reason: native.reason })
      }

      yield* Effect.logInfo("llm runtime selected").pipe(
        Effect.annotateLogs({
          "llm.runtime": "ai-sdk",
          "llm.provider": input.model.providerID,
          "llm.model": input.model.id,
        }),
      )
      // Default runtime path: AI SDK owns provider execution and tool dispatch;
      // LLMAISDK.toLLMEvents below normalizes fullStream parts for the processor.
      const aiSdkStarted = Date.now()
      // Loop counter: how many reminders this invocation already injected. Reset per
      // invocation so a long turn cannot accumulate them.
      let loopNudges = 0
      const result = streamText({
        onError(error) {
          l.error("ai-sdk stream error", {
            runtime: "ai-sdk",
            maxRetries: input.retries ?? 0,
            error: errorDetails(error),
          })
        },
        async experimental_repairToolCall(failed) {
          const lower = failed.toolCall.toolName.toLowerCase()
          if (lower !== failed.toolCall.toolName && prepared.tools[lower]) {
            l.info("repairing tool call", {
              tool: failed.toolCall.toolName,
              repaired: lower,
            })
            return {
              ...failed.toolCall,
              toolName: lower,
            }
          }
          return {
            ...failed.toolCall,
            input: JSON.stringify({
              tool: failed.toolCall.toolName,
              error: failed.error.message,
            }),
            toolName: "invalid",
          }
        },
        temperature: prepared.params.temperature,
        topP: prepared.params.topP,
        topK: prepared.params.topK,
        providerOptions: ProviderTransform.providerOptions(input.model, prepared.params.options),
        activeTools: Object.keys(prepared.tools).filter((x) => x !== "invalid"),
        tools: prepared.tools,
        toolChoice: input.toolChoice,
        maxOutputTokens: prepared.params.maxOutputTokens,
        abortSignal: input.abort,
        headers: prepared.headers,
        maxRetries: input.retries ?? 0,
        messages: prepared.messages,
        // H1: chain tool rounds inside this single provider invocation instead of
        // letting the SDK stop at its default single step (`stepCountIs(1)`).
        stopWhen: stepCountIs(Math.max(1, input.maxSteps ?? DEFAULT_MAX_PROVIDER_STEPS)),
        // H1: `prepared.messages` ends with the volatile working-state card. Within
        // one provider invocation the SDK appends each step's assistant and
        // tool-result messages *after* that card, so it would drift into the middle
        // of the next step's prompt — replaying volatile state into the cached
        // history. Re-attach it as the last message of every step.
        prepareStep: ({ messages: stepMessages, steps }) => {
          // A steer that arrived during the previous step belongs to the step about to start.
          // Appending it leaves every byte before it untouched, so the provider's cached prefix
          // survives; it is also why this must stay a tail append and never a re-sort.
          const steered = input.steer?.() ?? []
          // Loop counter: retire the reminder injected at an earlier step before deciding
          // whether this step earns a new one. Leaving the old one would turn the reminder
          // into the pollution it denounces, and both edits are tail-only, so the cached
          // prefix stays byte-identical.
          const unreminded = stripLoopNudge(stepMessages)
          // `OPENCODE_LOOP_COUNTER=0` coupe le rappel sans toucher au reste : c'est le seul
          // moyen honnête de mesurer son effet, en comparant deux serveurs sur la même tâche.
          // Au premier step d'un tour, `steps` est vide : le seul signal disponible est le
          // tour precedent, lu dans l'historique. Sans lui le compteur ne voyait que
          // l'interieur d'un tour et se declenchait sur les steps de fin, ou l'appel unique
          // est inevitable — mesure A/B : aucun effet.
          const previousTurnCalls = steps.length === 0 ? previousTurnToolCalls(unreminded) : undefined
          // Releve de diagnostic derriere un drapeau : il a servi a trouver que lire le
          // dernier message assistant donnait 0 appel, la reponse finale du tour etant muette,
          // et que les cartes injectees en queue brouillaient la frontiere de tour.
          if (steps.length === 0 && process.env.OPENCODE_LOOP_COUNTER_DEBUG === "1") {
            l.info("loop counter turn probe", { previousTurnCalls, messages: unreminded.length })
          }
          // Desactive par defaut : mesure A/B sur deux jeux de taches, le rappel ne reduit
          // pas le gaspillage et l'augmente quand l'appel unique est legitime.
          // - tache demandant de lire 6 fichiers (regroupement possible) : 2,07 appels/step
          //   avec rappel contre 1,79 sans, ecart dans le bruit ;
          // - taches demandant explicitement UN fichier par tour : 8,33 steps et 6,00 appels
          //   par session avec rappel contre 6,67 et 5,00 sans, et 92 % de steps a <=1 appel
          //   contre 80 % — le rappel pousse a faire des steps en plus.
          // Il reste disponible derriere OPENCODE_LOOP_COUNTER=1 pour qui veut l'essayer.
          const nudge =
            process.env.OPENCODE_LOOP_COUNTER === "1"
              ? batchNudge({ steps, nudged: loopNudges, previousTurnCalls })
              : undefined
          // Sans trace, une absence de difference entre deux runs serait indistinguable d'un
          // compteur qui ne se declenche jamais.
          if (nudge !== undefined) {
            l.info("loop counter nudge", {
              calls: nudge.calls,
              scope: nudge.scope,
              step: steps.length,
              nudges: loopNudges,
            })
          }
          if (nudge !== undefined) loopNudges++
          const reminded: ModelMessage[] =
            nudge === undefined ? unreminded : [...unreminded, { role: "user", content: nudge.text }]
          const base = steered.length > 0 ? [...reminded, ...steered] : reminded
          const tail = prepared.messages.at(-1)
          if (
            tail === undefined ||
            tail.role !== "user" ||
            typeof tail.content !== "string" ||
            !tail.content.includes(WorkingState.MARKER)
          )
            return { messages: base }
          return { messages: [...base.filter((message) => message !== tail), tail] }
        },
        model: wrapLanguageModel({
          model: language,
          middleware: [
            {
              specificationVersion: "v3" as const,
              async transformParams(args) {
                if (args.type === "stream") {
                  // @ts-expect-error
                  args.params.prompt = ProviderTransform.message(
                    args.params.prompt,
                    input.model,
                    prepared.messageTransformOptions,
                  )
                }
                return args.params
              },
            },
            ...(observe ? [CachePrefixAdapters.aiSDK(observe)] : []),
          ],
        }),
        experimental_telemetry: {
          isEnabled: cfg.experimental?.openTelemetry,
          functionId: "session.llm",
          tracer: telemetryTracer,
          metadata: {
            userId: cfg.username ?? "unknown",
            sessionId: input.sessionID,
          },
        },
      })
      l.info("ai-sdk stream initialized", {
        duration: elapsed(aiSdkStarted),
        totalDuration: elapsed(runStarted),
        maxRetries: input.retries ?? 0,
        messages: prepared.messages.length,
        tools: Object.keys(prepared.tools).length,
      })
      return {
        type: "ai-sdk" as const,
        result,
      }
    })

    const stream: Interface["stream"] = (input) =>
      Stream.scoped(
        Stream.unwrap(
          Effect.gen(function* () {
            const streamStarted = Date.now()
            const l = log
              .clone()
              .tag("providerID", input.model.providerID)
              .tag("modelID", input.model.id)
              .tag("session.id", input.sessionID)
              .tag("small", (input.small ?? false).toString())
              .tag("agent", input.agent.name)
              .tag("mode", input.agent.mode)
            l.info("stream lifecycle started", {
              providerID: input.model.providerID,
              modelID: input.model.id,
            })
            const ctrl = yield* Effect.acquireRelease(
              Effect.sync(() => new AbortController()),
              (ctrl) => Effect.sync(() => ctrl.abort()),
            )

            const result = yield* run({ ...input, abort: ctrl.signal })

            const llmStream = (() => {
              if (result.type === "native") return result.stream

              // Adapter seam: both runtimes expose the same LLMEvent stream. Native
              // already returns one; AI SDK streams are converted here.
              const state = LLMAISDK.adapterState()
              return Stream.fromAsyncIterable(result.result.fullStream, (e) =>
                e instanceof Error ? e : new Error(String(e)),
              ).pipe(
                Stream.mapEffect((event) => LLMAISDK.toLLMEvents(state, event)),
                Stream.flatMap((events) => Stream.fromIterable(events)),
              )
            })()

            const baseStream = llmStream.pipe(
              Stream.tapError((error) =>
                Effect.sync(() => {
                  l.error("stream lifecycle failed", {
                    runtime: result.type,
                    duration: elapsed(streamStarted),
                    error: errorDetails(error),
                  })
                }),
              ),
              Stream.ensuring(
                Effect.sync(() => {
                  l.info("stream lifecycle finished", {
                    runtime: result.type,
                    duration: elapsed(streamStarted),
                  })
                }),
              ),
            )

            // Watchdog: if no event arrives for `idleTimeoutMs` — provider sent a
            // head chunk then stalled — FAIL the stream so the session turn stops
            // instead of hanging. Stream.fail (not empty) is required so runDrain
            // fails.
            //
            // H8: OFF by default (opt-in). Arming it after the first event was not
            // enough: the `question` tool call is itself a stream event, so the
            // operator's thinking time that follows is an ordinary inter-chunk gap.
            // Measured here: a healthy turn failed with `stream produced no event
            // within 300000ms` while the operator was answering a question. The
            // bound cannot tell "waiting for the user" from "provider stalled", so
            // it is only armed when an operator asks for it explicitly.
            //
            // `idleTimeoutMs` comes from OPENCODE_EXPERIMENTAL_STREAM_TIMEOUT_MS
            // only, and stays defeatable with OPENCODE_DISABLE_STREAM_TIMEOUT.
            const idleTimeoutMs = flags.disableStreamTimeout
              ? undefined
              : flags.streamTimeoutMs
            return idleTimeoutMs === undefined
              ? baseStream
              : withIdleTimeout(baseStream, idleTimeoutMs)
          }),
        ),
      )

    return Service.of({ stream })
  }),
)

/**
 * H8: cap *inter-chunk* inactivity. The first pull is unbounded, so a turn that
 * waits on the user before the provider emits anything is never cut; every
 * subsequent gap fails the stream with `StreamTimeoutError` after `ms`.
 */
function withIdleTimeout<A, E, R>(
  self: Stream.Stream<A, E, R>,
  ms: number,
): Stream.Stream<A, E | StreamTimeoutError, R> {
  return Stream.unwrap(
    Effect.gen(function* () {
      const pull = yield* Stream.toPull(self)
      let first = true
      const guarded = Effect.suspend(() => {
        if (first) {
          first = false
          return pull
        }
        return pull.pipe(
          Effect.timeoutOrElse({
            duration: Duration.millis(ms),
            orElse: () => Effect.fail(new StreamTimeoutError(ms)),
          }),
        )
      })
      return Stream.fromPull(Effect.succeed(guarded))
    }),
  )
}

export const layer = live.pipe(
  Layer.provide(Permission.defaultLayer),
  Layer.provide(Session.defaultLayer),
  Layer.provide(Todo.defaultLayer),
)

export const defaultLayer = Layer.suspend(() =>
  layer.pipe(
    Layer.provide(Auth.defaultLayer),
    Layer.provide(Config.defaultLayer),
    Layer.provide(Provider.defaultLayer),
    Layer.provide(Plugin.defaultLayer),
    Layer.provide(
      LLMClient.layer.pipe(Layer.provide(Layer.mergeAll(RequestExecutor.defaultLayer, WebSocketExecutor.layer))),
    ),
    Layer.provide(RuntimeFlags.defaultLayer),
  ),
)

export const hasToolCalls = LLMRequestPrep.hasToolCalls

export * as LLM from "./llm"
