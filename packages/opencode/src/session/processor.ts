import { Image } from "@/image/image"
import { ArtifactStore } from "@/artifact/store"
import { Cause, Deferred, Effect, Exit, Layer, Context, Scope, Schema } from "effect"
import * as Stream from "effect/Stream"
import { Agent } from "@/agent/agent"
import { Bus } from "@/bus"
import { Config } from "@/config/config"
import { Permission } from "@/permission"
import { Plugin } from "@/plugin"
import { Snapshot } from "@/snapshot"
import * as Session from "./session"
import { LLM } from "./llm"
import { MessageV2 } from "./message-v2"
import { takeCancelCause } from "./cancel-cause"
import { isOverflow } from "./overflow"
import { PartID } from "./schema"
import type { SessionID } from "./schema"
import { SessionRetry } from "./retry"
import { SessionStatus } from "./status"
import { SessionSummary } from "./summary"
import type { Provider } from "@/provider/provider"
import { Question } from "@/question"
import { errorMessage } from "@/util/error"
import * as Log from "@opencode-ai/core/util/log"
import { isRecord } from "@/util/record"
import { EventV2Bridge } from "@/event-v2-bridge"
import { SessionEvent } from "@opencode-ai/core/session-event"
import { ModelV2 } from "@opencode-ai/core/model"
import { ProviderV2 } from "@opencode-ai/core/provider"
import * as DateTime from "effect/DateTime"
import { RuntimeFlags } from "@/effect/runtime-flags"
import { Usage, type LLMEvent } from "@opencode-ai/llm"
import { Truncate } from "@/tool/truncate"
import { INSPECTION_DEDUPE_TOOLS, ReadLedger } from "@/tool/read-ledger"
import { isLeanTerminalTool, leanToolOutputBudget } from "@/tool/lean-output-policy"
import { compactTerminalOutput, createTerminalPollState } from "@/tool/terminal-output"
import { InstanceState } from "@/effect/instance-state"

const DOOM_LOOP_THRESHOLD = 3
const log = Log.create({ service: "session.processor" })

/**
 * Terminal spinner characters that can leak into captured tool output when
 * a progress indicator writes to the same PTY/stderr (missing \r → frames stack).
 * U+2800–U+28FF = Braille dots, used by @clack/prompts, ora, etc.
 */
const BRAILLE_RANGE = /[\u2800-\u28FF]/g
const REPEATED_SPINNER = /(?:[\u2800-\u28FF]\s*){3,}/g
/** Compaction truncation message that may appear in auto-continuation responses. */
const COMPACTION_TRUNCATION = /\[Tool output truncated for compaction: omitted \d+ chars\]/g

function stripTerminalArtifacts(text: string): string {
  return text.replace(REPEATED_SPINNER, "").replace(COMPACTION_TRUNCATION, "").replace(BRAILLE_RANGE, "").trim()
}

export type Result = "compact" | "stop" | "continue"

export interface Handle {
  readonly message: MessageV2.Assistant
  readonly updateToolCall: (
    toolCallID: string,
    update: (part: MessageV2.ToolPart) => MessageV2.ToolPart,
  ) => Effect.Effect<MessageV2.ToolPart | undefined>
  readonly completeToolCall: (
    toolCallID: string,
    output: {
      title: string
      metadata: Record<string, any>
      output: string
      attachments?: MessageV2.FilePart[]
    },
  ) => Effect.Effect<void>
  readonly process: (streamInput: LLM.StreamInput) => Effect.Effect<Result>
}

type Input = {
  assistantMessage: MessageV2.Assistant
  sessionID: SessionID
  model: Provider.Model
  // H4: turn-scoped carrier. `create` is re-invoked per step, so `ctx` cannot
  // hold the end-of-step hash across steps; the caller owns this mutable slot.
  // `create` reads it as the pre-mutation base and `step-finish` writes it back,
  // so one step pays one capture instead of two.
  // H1: the same slot also carries the number of SDK steps already consumed by
  // this turn, so the multi-step continuation stays within the turn's budget of
  // `agent.steps` (which the external loop trusts `create` to respect).
  carrier?: { snapshot?: string; steps?: number }
}

export interface Interface {
  readonly create: (input: Input) => Effect.Effect<Handle>
}

type ToolCall = {
  partID: MessageV2.ToolPart["id"]
  messageID: MessageV2.ToolPart["messageID"]
  sessionID: MessageV2.ToolPart["sessionID"]
  done: Deferred.Deferred<void>
  inputEnded: boolean
}

interface ProcessorContext extends Input {
  toolcalls: Record<string, ToolCall>
  shouldBreak: boolean
  snapshot: string | undefined
  blocked: boolean
  needsCompaction: boolean
  currentText: MessageV2.TextPart | undefined
  reasoningMap: Record<string, MessageV2.ReasoningPart>
  // H8: set once any content has streamed for the current step (first text-delta
  // or tool-call) and reset only at the step entry. Unlike `currentText` it is
  // NOT cleared when a text block closes, so the retry guard below still sees
  // "work already billed" for an error raised after a block ended.
  streamed: boolean
}

type StreamEvent = LLMEvent

export class Service extends Context.Service<Service, Interface>()("@opencode/SessionProcessor") {}

export const layer = Layer.effect(
  Service,
  Effect.gen(function* () {
    const session = yield* Session.Service
    const config = yield* Config.Service
    const bus = yield* Bus.Service
    const snapshot = yield* Snapshot.Service
    const agents = yield* Agent.Service
    const llm = yield* LLM.Service
    const permission = yield* Permission.Service
    const plugin = yield* Plugin.Service
    const summary = yield* SessionSummary.Service
    const scope = yield* Scope.Scope
    const status = yield* SessionStatus.Service
    const image = yield* Image.Service
    const events = yield* EventV2Bridge.Service
    const flags = yield* RuntimeFlags.Service
    const truncate = yield* Effect.serviceOption(Truncate.Service)
    const terminalPolls = yield* InstanceState.make(() => Effect.sync(createTerminalPollState))

    // A refused git launch must never abort the turn: the snapshot is an
    // auxiliary capture, so a host that denies it degrades the recorded diff
    // instead of killing the run. This is the path that parked the Pstudio
    // session at step start (`EPERM ... uv_spawn 'git'` at 08:52).
    const trackSnapshot = snapshot.track().pipe(
      Effect.catchCause((cause) =>
        Effect.sync(() => {
          log.warn("snapshot capture skipped", { cause })
          return undefined
        }),
      ),
    )

    const create = Effect.fn("SessionProcessor.create")(function* (input: Input) {
      // Pre-capture snapshot before the LLM stream starts. The AI SDK
      // may execute tools internally before emitting start-step events,
      // so capturing inside the event handler can be too late.
      // Steps >= 2 reuse the previous step's end hash (carrier): nothing
      // mutates the worktree between a step-finish and the next step's start,
      // so that hash is the same pre-mutation tree and a fresh `write-tree`
      // would be a redundant spawn.
      const initialSnapshot = input.carrier?.snapshot ?? (yield* trackSnapshot)
      const ctx: ProcessorContext = {
        assistantMessage: input.assistantMessage,
        sessionID: input.sessionID,
        model: input.model,
        toolcalls: {},
        shouldBreak: false,
        snapshot: initialSnapshot,
        blocked: false,
        needsCompaction: false,
        currentText: undefined,
        reasoningMap: {},
        streamed: false,
        // H1: the turn-scoped carrier is owned by the caller (prompt.ts) and must be
        // shared by reference, so the cumulative SDK-step count written on drain is
        // visible to the external loop and the next `create` call.
        carrier: input.carrier,
      }
      let aborted = false
      let abortCause: string | undefined
      const slog = log.clone().tag("session.id", input.sessionID).tag("messageID", input.assistantMessage.id)
      let streamEventCounts: Partial<Record<StreamEvent["type"], number>> = {}

      const parse = (e: unknown) =>
        MessageV2.fromError(e, {
          providerID: input.model.providerID,
          aborted,
          cause: abortCause,
        })

      const duration = (start: number | undefined, end = Date.now()) => (start ? end - start : undefined)

      const settleToolCall = Effect.fn("SessionProcessor.settleToolCall")(function* (toolCallID: string) {
        const done = ctx.toolcalls[toolCallID]?.done
        delete ctx.toolcalls[toolCallID]
        if (done) yield* Deferred.succeed(done, undefined).pipe(Effect.ignore)
      })

      const readToolCall = Effect.fn("SessionProcessor.readToolCall")(function* (toolCallID: string) {
        const call = ctx.toolcalls[toolCallID]
        if (!call) return undefined
        const part = yield* session.getPart({
          partID: call.partID,
          messageID: call.messageID,
          sessionID: call.sessionID,
        })
        if (!part || part.type !== "tool") {
          delete ctx.toolcalls[toolCallID]
          return undefined
        }
        return { call, part }
      })

      const updateToolCall = Effect.fn("SessionProcessor.updateToolCall")(function* (
        toolCallID: string,
        update: (part: MessageV2.ToolPart) => MessageV2.ToolPart,
      ) {
        const match = yield* readToolCall(toolCallID)
        if (!match) return undefined
        const part = yield* session.updatePart(update(match.part))
        ctx.toolcalls[toolCallID] = {
          ...match.call,
          partID: part.id,
          messageID: part.messageID,
          sessionID: part.sessionID,
        }
        return part
      })

      // Seal the argument-generation window exactly once; later events (tool-call
      // after tool-input-end) must not extend it, since the rest is execution.
      const closeToolInput = (part: MessageV2.ToolPart): MessageV2.ToolPart["time"] =>
        part.time?.end !== undefined ? part.time : { start: part.time?.start ?? Date.now(), end: Date.now() }

      // Local object identity plus exact output, not tool-supplied marker fields.
      const terminalEvidence = new WeakMap<object, { partID: string; output: string }>()
      const normalizeTerminalOutput = Effect.fn("SessionProcessor.normalizeTerminalOutput")(function* (
        part: MessageV2.ToolPart,
        output: { output: string; metadata: Record<string, unknown> },
      ) {
        const trusted = terminalEvidence.get(output.metadata)
        if (
          !flags.experimentalLeanOutputBudget ||
          truncate._tag !== "Some" ||
          !isLeanTerminalTool(part.tool, part.state.input) ||
          (trusted?.partID === part.id && trusted.output === output.output)
        ) return output
        const compact = yield* compactTerminalOutput({
          tool: part.tool,
          args: part.state.input,
          sessionID: ctx.sessionID,
          output: output.output,
          metadata: output.metadata,
          durationMs: part.state.status === "running" ? Date.now() - part.state.time.start : undefined,
          polls: yield* InstanceState.get(terminalPolls),
          store: truncate.value,
        })
        terminalEvidence.set(compact.metadata, { partID: part.id, output: compact.output })
        return compact
      })

      const completeToolCall = Effect.fn("SessionProcessor.completeToolCall")(function* (
        toolCallID: string,
        output: {
          title: string
          metadata: Record<string, any>
          output: string
          attachments?: MessageV2.FilePart[]
        },
      ) {
        const match = yield* readToolCall(toolCallID)
        if (!match || match.part.state.status !== "running") return
        const normalized = yield* normalizeTerminalOutput(match.part, output)
        // An inspection repeated verbatim is already in context: withhold the
        // duplicated bytes instead of paying for them twice. The tool has still
        // run, so a build or a mutation is never skipped — only the rendering is.
        const duplicate = INSPECTION_DEDUPE_TOOLS.has(match.part.tool)
          ? ReadLedger.withholdInspection(ctx.sessionID, match.part.tool, normalized.output)
          : undefined
        const stored = duplicate === undefined ? normalized : { ...normalized, output: duplicate }
        const end = Date.now()
        yield* session.updatePart({
          ...match.part,
          state: {
            status: "completed",
            input: match.part.state.input,
            output: stored.output,
            metadata: stored.metadata,
            title: output.title,
            time: { start: match.part.state.time.start, end },
            attachments: output.attachments,
          },
        })
        slog.debug("tool.completed", {
          toolCallID,
          tool: match.part.tool,
          duration: duration(match.part.state.time.start, end),
          outputLength: stored.output.length,
          attachments: output.attachments?.length ?? 0,
          providerExecuted: match.part.metadata?.providerExecuted === true,
        })
        yield* settleToolCall(toolCallID)
      })

      const failToolCall = Effect.fn("SessionProcessor.failToolCall")(function* (toolCallID: string, error: unknown) {
        const match = yield* readToolCall(toolCallID)
        if (!match || match.part.state.status !== "running") return false
        const end = Date.now()
        const blocked = error instanceof Permission.RejectedError || error instanceof Question.RejectedError
        yield* session.updatePart({
          ...match.part,
          state: {
            status: "error",
            input: match.part.state.input,
            error: errorMessage(error),
            time: { start: match.part.state.time.start, end },
          },
        })
        if (blocked) {
          ctx.blocked = ctx.shouldBreak
        }
        slog.warn("tool.failed", {
          toolCallID,
          tool: match.part.tool,
          duration: duration(match.part.state.time.start, end),
          blocked,
          shouldBreak: ctx.shouldBreak,
          error: errorMessage(error),
        })
        yield* settleToolCall(toolCallID)
        return true
      })

      const finishReasoning = Effect.fn("SessionProcessor.finishReasoning")(function* (reasoningID: string) {
        if (!(reasoningID in ctx.reasoningMap)) return
        // TODO(v2): Temporary dual-write while migrating session messages to v2 events.
        if (flags.experimentalEventSystem) {
          yield* events.publish(SessionEvent.Reasoning.Ended, {
            sessionID: ctx.sessionID,
            reasoningID,
            text: ctx.reasoningMap[reasoningID].text,
            timestamp: DateTime.makeUnsafe(Date.now()),
          })
        }
        // oxlint-disable-next-line no-self-assign -- reactivity trigger
        ctx.reasoningMap[reasoningID].text = ctx.reasoningMap[reasoningID].text
        ctx.reasoningMap[reasoningID].time = { ...ctx.reasoningMap[reasoningID].time, end: Date.now() }
        yield* session.updatePart(ctx.reasoningMap[reasoningID])
        delete ctx.reasoningMap[reasoningID]
      })

      const ensureToolCall = Effect.fn("SessionProcessor.ensureToolCall")(function* (input: {
        id: string
        name: string
        providerExecuted?: boolean
      }) {
        const existing = yield* readToolCall(input.id)
        if (existing) {
          if (!input.providerExecuted || existing.part.metadata?.providerExecuted) return existing
          const part = yield* session.updatePart({
            ...existing.part,
            metadata: { ...existing.part.metadata, providerExecuted: true },
          })
          ctx.toolcalls[input.id] = {
            ...existing.call,
            partID: part.id,
            messageID: part.messageID,
            sessionID: part.sessionID,
          }
          return { call: ctx.toolcalls[input.id], part }
        }
        // TODO(v2): Temporary dual-write while migrating session messages to v2 events.
        if (flags.experimentalEventSystem) {
          yield* events.publish(SessionEvent.Tool.Input.Started, {
            sessionID: ctx.sessionID,
            callID: input.id,
            name: input.name,
            timestamp: DateTime.makeUnsafe(Date.now()),
          })
        }
        const part = yield* session.updatePart({
          id: PartID.ascending(),
          messageID: ctx.assistantMessage.id,
          sessionID: ctx.assistantMessage.sessionID,
          type: "tool",
          tool: input.name,
          callID: input.id,
          state: { status: "pending", input: {}, raw: "" },
          metadata: input.providerExecuted ? { providerExecuted: true } : undefined,
          time: { start: Date.now() },
        } satisfies MessageV2.ToolPart)
        ctx.toolcalls[input.id] = {
          done: yield* Deferred.make<void>(),
          partID: part.id,
          messageID: part.messageID,
          sessionID: part.sessionID,
          inputEnded: false,
        }
        slog.debug("tool.created", {
          toolCallID: input.id,
          tool: input.name,
          providerExecuted: input.providerExecuted === true,
        })
        return { call: ctx.toolcalls[input.id], part }
      })

      const isFilePart = (value: unknown): value is MessageV2.FilePart => Schema.is(MessageV2.FilePart)(value)

      const toolResultOutput = (
        value: Extract<StreamEvent, { type: "tool-result" }>,
        args: Record<string, unknown>,
      ): { title: string; metadata: Record<string, any>; output: string; attachments?: MessageV2.FilePart[] } => {
        if (
          isRecord(value.result.value) &&
          typeof value.result.value.output === "string" &&
          (!flags.experimentalLeanOutputBudget || isRecord(value.result.value.metadata) || !isLeanTerminalTool(value.name, args))
        ) {
          return {
            title: typeof value.result.value.title === "string" ? value.result.value.title : value.name,
            metadata: {
              ...Object.fromEntries(Object.entries(value.result.value).filter(([key]) => !["output", "title", "metadata", "attachments"].includes(key))),
              ...(isRecord(value.result.value.metadata) ? value.result.value.metadata : {}),
            },
            output: value.result.value.output,
            attachments: Array.isArray(value.result.value.attachments)
              ? value.result.value.attachments.filter(isFilePart)
              : undefined,
          }
        }
        return {
          title: value.name,
          metadata: value.result.type === "json" && isRecord(value.result.value) ? value.result.value : {},
          output:
            typeof value.result.value === "string" ? value.result.value : (JSON.stringify(value.result.value) ?? ""),
        }
      }

      const toolInput = (value: unknown): Record<string, any> => (isRecord(value) ? value : { value })

      const handleEvent = Effect.fnUntraced(function* (value: StreamEvent) {
        streamEventCounts[value.type] = (streamEventCounts[value.type] ?? 0) + 1
        // H8: once any content has streamed this step, the session retry must not
        // reopen the stream from zero (that would discard and re-bill the text
        // already received). Consumed by the retry guard in `process`.
        if (value.type === "text-delta" || value.type === "tool-call") ctx.streamed = true
        switch (value.type) {
          case "reasoning-start":
            if (value.id in ctx.reasoningMap) return
            // TODO(v2): Temporary dual-write while migrating session messages to v2 events.
            if (flags.experimentalEventSystem) {
              yield* events.publish(SessionEvent.Reasoning.Started, {
                sessionID: ctx.sessionID,
                reasoningID: value.id,
                timestamp: DateTime.makeUnsafe(Date.now()),
              })
            }
            ctx.reasoningMap[value.id] = {
              id: PartID.ascending(),
              messageID: ctx.assistantMessage.id,
              sessionID: ctx.assistantMessage.sessionID,
              type: "reasoning",
              text: "",
              time: { start: Date.now() },
              metadata: value.providerMetadata,
            }
            yield* session.updatePart(ctx.reasoningMap[value.id])
            return

          case "reasoning-delta":
            // Match dev: silently drop orphan deltas (no preceding reasoning-start).
            if (!(value.id in ctx.reasoningMap)) return
            ctx.reasoningMap[value.id].text += value.text
            if (value.providerMetadata) ctx.reasoningMap[value.id].metadata = value.providerMetadata
            yield* session.updatePartDelta({
              sessionID: ctx.reasoningMap[value.id].sessionID,
              messageID: ctx.reasoningMap[value.id].messageID,
              partID: ctx.reasoningMap[value.id].id,
              field: "text",
              delta: value.text,
            })
            return

          case "reasoning-end":
            if (value.providerMetadata && value.id in ctx.reasoningMap) {
              ctx.reasoningMap[value.id].metadata = value.providerMetadata
            }
            yield* finishReasoning(value.id)
            return

          case "tool-input-start":
            if (ctx.assistantMessage.summary) {
              throw new Error(`Tool call not allowed while generating summary: ${value.name}`)
            }
            yield* ensureToolCall(value)
            return

          case "tool-input-delta":
            // AI SDK emits a final `tool-call` with the parsed `input`; accumulating
            // delta fragments into `state.raw` is redundant work for no current consumer.
            return

          case "tool-input-end": {
            const toolCall = yield* ensureToolCall(value)
            // TODO(v2): Temporary dual-write while migrating session messages to v2 events.
            if (flags.experimentalEventSystem) {
              yield* events.publish(SessionEvent.Tool.Input.Ended, {
                sessionID: ctx.sessionID,
                callID: value.id,
                text: "",
                timestamp: DateTime.makeUnsafe(Date.now()),
              })
            }
            ctx.toolcalls[value.id] = { ...toolCall.call, inputEnded: true }
            yield* updateToolCall(value.id, (match) => ({ ...match, time: closeToolInput(match) }))
            return
          }

          case "tool-call": {
            if (ctx.assistantMessage.summary) {
              throw new Error(`Tool call not allowed while generating summary: ${value.name}`)
            }
            const toolCall = yield* ensureToolCall(value)
            const input = toolInput(value.input)
            if (!toolCall.call.inputEnded) {
              // TODO(v2): Temporary dual-write while migrating session messages to v2 events.
              if (flags.experimentalEventSystem) {
                yield* events.publish(SessionEvent.Tool.Input.Ended, {
                  sessionID: ctx.sessionID,
                  callID: value.id,
                  text: "",
                  timestamp: DateTime.makeUnsafe(Date.now()),
                })
              }
            }
            // TODO(v2): Temporary dual-write while migrating session messages to v2 events.
            if (flags.experimentalEventSystem) {
              yield* events.publish(SessionEvent.Tool.Called, {
                sessionID: ctx.sessionID,
                callID: value.id,
                tool: value.name,
                input,
                provider: {
                  executed: toolCall.part.metadata?.providerExecuted === true,
                  ...(value.providerMetadata ? { metadata: value.providerMetadata } : {}),
                },
                timestamp: DateTime.makeUnsafe(Date.now()),
              })
            }
            yield* updateToolCall(value.id, (match) => ({
              ...match,
              tool: value.name,
              time: closeToolInput(match),
              state:
                match.state.status === "running"
                  ? { ...match.state, input }
                  : {
                      status: "running",
                      input,
                      time: { start: Date.now() },
                    },
              metadata: match.metadata?.providerExecuted
                ? { ...value.providerMetadata, providerExecuted: true }
                : value.providerMetadata,
            }))
            slog.debug("tool.running", {
              toolCallID: value.id,
              tool: value.name,
              inputEnded: toolCall.call.inputEnded,
              providerExecuted: toolCall.part.metadata?.providerExecuted === true,
              inputKeys: Object.keys(input),
            })

            const parts = MessageV2.parts(ctx.assistantMessage.id)
            const recentParts = parts.slice(-DOOM_LOOP_THRESHOLD)

            if (
              recentParts.length !== DOOM_LOOP_THRESHOLD ||
              !recentParts.every(
                (part) =>
                  part.type === "tool" &&
                  part.tool === value.name &&
                  part.state.status !== "pending" &&
                  JSON.stringify(part.state.input) === JSON.stringify(input),
              )
            ) {
              return
            }

            const agent = yield* agents.get(ctx.assistantMessage.agent)
            yield* permission.ask({
              permission: "doom_loop",
              patterns: [value.name],
              sessionID: ctx.assistantMessage.sessionID,
              metadata: { tool: value.name, input },
              always: [value.name],
              ruleset: agent.permission,
            })
            return
          }

          case "tool-result": {
            const toolCall = yield* readToolCall(value.id)
            if (!toolCall && MessageV2.parts(ctx.assistantMessage.id).some(
              (part) => part.type === "tool" && part.callID === value.id && part.state.status === "completed",
            )) return
            const rawOutput = toolResultOutput(value, toolCall?.part.state.input ?? {})
            const terminal = toolCall && isLeanTerminalTool(toolCall.part.tool, toolCall.part.state.input)
            if (toolCall) {
              const compact = yield* normalizeTerminalOutput(toolCall.part, rawOutput)
              rawOutput.output = compact.output
              rawOutput.metadata = compact.metadata
            }
            if (!terminal || !flags.experimentalLeanOutputBudget) rawOutput.output = stripTerminalArtifacts(rawOutput.output)
            const outputBudget = toolCall ? leanToolOutputBudget(toolCall.part.tool) : undefined
            if (!terminal && flags.experimentalLeanOutputBudget && truncate._tag === "Some" && toolCall && outputBudget) {
              const agent = yield* agents.get(ctx.assistantMessage.agent)
              const bounded = yield* truncate.value.output(
                rawOutput.output,
                { maxLines: outputBudget.maxLines, maxBytes: outputBudget.maxChars, direction: outputBudget.direction },
                agent,
              )
              rawOutput.output = bounded.content
              rawOutput.metadata = {
                ...rawOutput.metadata,
                leanOutputBudget: {
                  applied: true,
                  maxChars: outputBudget.maxChars,
                  maxLines: outputBudget.maxLines,
                  truncated: bounded.truncated,
                  ...(bounded.truncated ? { outputPath: bounded.outputPath } : {}),
                },
              }
            }
            const normalized = yield* Effect.forEach(rawOutput.attachments ?? [], (attachment) =>
              attachment.mime.startsWith("image/")
                ? image.normalize(attachment).pipe(
                    Effect.catchIf(
                      (error) => error instanceof Image.ResizerUnavailableError,
                      () => Effect.succeed(attachment),
                    ),
                    Effect.exit,
                  )
                : Effect.succeed(Exit.succeed<MessageV2.FilePart>(attachment)),
            )
            const omitted = normalized.filter(Exit.isFailure).length
            const attachments = normalized.filter(Exit.isSuccess).map((item) => item.value)
            const output = {
              ...rawOutput,
              output:
                omitted === 0
                  ? rawOutput.output
                  : `${rawOutput.output}\n\n[${omitted} image${omitted === 1 ? "" : "s"} omitted: could not be resized below the image size limit.]`,
              attachments: attachments.length ? attachments : undefined,
            }
            // TODO(v2): Temporary dual-write while migrating session messages to v2 events.
            if (flags.experimentalEventSystem) {
              yield* events.publish(SessionEvent.Tool.Success, {
                sessionID: ctx.sessionID,
                callID: value.id,
                structured: output.metadata,
                content: [
                  {
                    type: "text",
                    text: output.output,
                  },
                  ...(output.attachments?.map((item: MessageV2.FilePart) => ({
                    type: "file" as const,
                    uri: item.url,
                    mime: item.mime,
                    name: item.filename,
                  })) ?? []),
                ],
                provider: {
                  executed: value.providerExecuted === true || toolCall?.part.metadata?.providerExecuted === true,
                },
                timestamp: DateTime.makeUnsafe(Date.now()),
              })
            }
            yield* completeToolCall(value.id, output)
            return
          }

          case "tool-error": {
            const toolCall = yield* readToolCall(value.id)
            // TODO(v2): Temporary dual-write while migrating session messages to v2 events.
            if (flags.experimentalEventSystem) {
              yield* events.publish(SessionEvent.Tool.Failed, {
                sessionID: ctx.sessionID,
                callID: value.id,
                error: {
                  type: "unknown",
                  message: value.message,
                },
                provider: {
                  executed: toolCall?.part.metadata?.providerExecuted === true,
                },
                timestamp: DateTime.makeUnsafe(Date.now()),
              })
            }
            yield* failToolCall(value.id, value.error ?? new Error(value.message))
            return
          }

          case "provider-error":
            throw new Error(value.message)

          case "step-start":
            // H4: reuse the carrier's end-of-previous-step hash before paying a
            // capture. `create` already does this for the pre-capture (`:161`), but
            // `step-finish` clears `ctx.snapshot` after the patch (`:787`), so
            // without consulting the carrier here every step >= 2 paid a fresh
            // `git write-tree` on an identical tree — 2N captures per turn instead
            // of N+1. The worktree cannot change between a step-finish and the next
            // step-start, so the carried hash is the correct pre-mutation base.
            if (!ctx.snapshot) ctx.snapshot = input.carrier?.snapshot ?? (yield* trackSnapshot)
            if (!ctx.assistantMessage.summary) {
              // TODO(v2): Temporary dual-write while migrating session messages to v2 events.
              if (flags.experimentalEventSystem) {
                yield* events.publish(SessionEvent.Step.Started, {
                  sessionID: ctx.sessionID,
                  agent: input.assistantMessage.agent,
                  model: {
                    id: ModelV2.ID.make(ctx.model.id),
                    providerID: ProviderV2.ID.make(ctx.model.providerID),
                    variant: ModelV2.VariantID.make(input.assistantMessage.variant ?? "default"),
                  },
                  snapshot: ctx.snapshot,
                  timestamp: DateTime.makeUnsafe(Date.now()),
                })
              }
            }
            yield* session.updatePart({
              id: PartID.ascending(),
              messageID: ctx.assistantMessage.id,
              sessionID: ctx.sessionID,
              snapshot: ctx.snapshot,
              type: "step-start",
            })
            return

          case "step-finish": {
            const stepFinishStart = Date.now()
            const completedSnapshot = yield* trackSnapshot
            // Publish the end-of-step hash as the next step's base.
            if (input.carrier) input.carrier.snapshot = completedSnapshot
            yield* Effect.forEach(Object.keys(ctx.reasoningMap), finishReasoning)
            const usage = Session.getUsage({
              model: ctx.model,
              usage: value.usage ?? new Usage({}),
              metadata: value.providerMetadata,
            })
            if (!ctx.assistantMessage.summary) {
              // TODO(v2): Temporary dual-write while migrating session messages to v2 events.
              if (flags.experimentalEventSystem) {
                yield* events.publish(SessionEvent.Step.Ended, {
                  sessionID: ctx.sessionID,
                  finish: value.reason,
                  cost: usage.cost,
                  tokens: usage.tokens,
                  snapshot: completedSnapshot,
                  timestamp: DateTime.makeUnsafe(Date.now()),
                })
              }
            }
            ctx.assistantMessage.finish = value.reason
            ctx.assistantMessage.cost += usage.cost
            ctx.assistantMessage.tokens = usage.tokens
            yield* session.updatePart({
              id: PartID.ascending(),
              reason: value.reason,
              snapshot: completedSnapshot,
              messageID: ctx.assistantMessage.id,
              sessionID: ctx.assistantMessage.sessionID,
              type: "step-finish",
              tokens: usage.tokens,
              cost: usage.cost,
            })
            yield* session.updateMessage(ctx.assistantMessage)
            if (ctx.snapshot) {
              const patchStart = Date.now()
              const patch = yield* snapshot.patch(ctx.snapshot)
              if (patch.files.length) {
                yield* session.updatePart({
                  id: PartID.ascending(),
                  messageID: ctx.assistantMessage.id,
                  sessionID: ctx.sessionID,
                  type: "patch",
                  hash: patch.hash,
                  files: patch.files,
                })
              }
              slog.debug("step.patch", {
                duration: duration(patchStart),
                files: patch.files.length,
              })
              ctx.snapshot = undefined
            }
            yield* summary
              .summarize({
                sessionID: ctx.sessionID,
                messageID: ctx.assistantMessage.parentID,
              })
              .pipe(Effect.ignore, Effect.forkIn(scope))
            if (
              !ctx.assistantMessage.summary &&
              isOverflow({ cfg: yield* config.get(), tokens: usage.tokens, model: ctx.model })
            ) {
              ctx.needsCompaction = true
            }
            slog.debug("step.finished", {
              duration: duration(stepFinishStart),
              reason: value.reason,
              cost: usage.cost,
              tokens: usage.tokens,
              needsCompaction: ctx.needsCompaction,
            })
            return
          }

          case "text-start":
            if (!ctx.assistantMessage.summary) {
              // TODO(v2): Temporary dual-write while migrating session messages to v2 events.
              if (flags.experimentalEventSystem) {
                yield* events.publish(SessionEvent.Text.Started, {
                  sessionID: ctx.sessionID,
                  timestamp: DateTime.makeUnsafe(Date.now()),
                })
              }
            }
            ctx.currentText = {
              id: PartID.ascending(),
              messageID: ctx.assistantMessage.id,
              sessionID: ctx.assistantMessage.sessionID,
              type: "text",
              text: "",
              time: { start: Date.now() },
              metadata: value.providerMetadata,
            }
            yield* session.updatePart(ctx.currentText)
            return

          case "text-delta":
            if (!ctx.currentText) return
            ctx.currentText.text += value.text
            if (value.providerMetadata) ctx.currentText.metadata = value.providerMetadata
            yield* session.updatePartDelta({
              sessionID: ctx.currentText.sessionID,
              messageID: ctx.currentText.messageID,
              partID: ctx.currentText.id,
              field: "text",
              delta: value.text,
            })
            return

          case "text-end":
            if (!ctx.currentText) return
            // oxlint-disable-next-line no-self-assign -- reactivity trigger
            ctx.currentText.text = ctx.currentText.text
            ctx.currentText.text = (yield* plugin.trigger(
              "experimental.text.complete",
              {
                sessionID: ctx.sessionID,
                messageID: ctx.assistantMessage.id,
                partID: ctx.currentText.id,
              },
              { text: ctx.currentText.text },
            )).text
            if (!ctx.assistantMessage.summary) {
              // TODO(v2): Temporary dual-write while migrating session messages to v2 events.
              if (flags.experimentalEventSystem) {
                yield* events.publish(SessionEvent.Text.Ended, {
                  sessionID: ctx.sessionID,
                  text: ctx.currentText.text,
                  timestamp: DateTime.makeUnsafe(Date.now()),
                })
              }
            }
            {
              const end = Date.now()
              ctx.currentText.time = { start: ctx.currentText.time?.start ?? end, end }
            }
            if (value.providerMetadata) ctx.currentText.metadata = value.providerMetadata
            yield* session.updatePart(ctx.currentText)
            ctx.currentText = undefined
            return

          case "finish":
            return
        }
      })

      const cleanup = Effect.fn("SessionProcessor.cleanup")(function* () {
        const cleanupStart = Date.now()
        let patchFiles = 0
        let interruptedTools = 0
        if (ctx.snapshot) {
          const patchStart = Date.now()
          const patch = yield* snapshot.patch(ctx.snapshot)
          patchFiles = patch.files.length
          if (patch.files.length) {
            yield* session.updatePart({
              id: PartID.ascending(),
              messageID: ctx.assistantMessage.id,
              sessionID: ctx.sessionID,
              type: "patch",
              hash: patch.hash,
              files: patch.files,
            })
          }
          slog.debug("cleanup.patch", {
            duration: duration(patchStart),
            files: patch.files.length,
          })
          ctx.snapshot = undefined
        }

        if (ctx.currentText) {
          const end = Date.now()
          ctx.currentText.time = { start: ctx.currentText.time?.start ?? end, end }
          yield* session.updatePart(ctx.currentText)
          ctx.currentText = undefined
        }

        for (const part of Object.values(ctx.reasoningMap)) {
          const end = Date.now()
          yield* session.updatePart({
            ...part,
            time: { start: part.time.start ?? end, end },
          })
        }
        ctx.reasoningMap = {}

        yield* Effect.forEach(
          Object.values(ctx.toolcalls),
          (call) => Deferred.await(call.done).pipe(Effect.timeout("250 millis"), Effect.ignore),
          { concurrency: "unbounded" },
        )

        for (const toolCallID of Object.keys(ctx.toolcalls)) {
          const match = yield* readToolCall(toolCallID)
          if (!match) continue
          const part = match.part
          const end = Date.now()
          const metadata = "metadata" in part.state && isRecord(part.state.metadata) ? part.state.metadata : {}
          yield* session.updatePart({
            ...part,
            time: closeToolInput(part),
            state: {
              ...part.state,
              status: "error",
              error: "Tool execution aborted",
              metadata: { ...metadata, interrupted: true },
              time: { start: "time" in part.state ? part.state.time.start : end, end },
            },
          })
          interruptedTools++
        }
        ctx.toolcalls = {}
        ctx.assistantMessage.time.completed = Date.now()
        yield* session.updateMessage(ctx.assistantMessage)
        slog.info("cleanup", {
          duration: duration(cleanupStart),
          patchFiles,
          interruptedTools,
          blocked: ctx.blocked,
          needsCompaction: ctx.needsCompaction,
          error: !!ctx.assistantMessage.error,
        })
      })

      const halt = Effect.fn("SessionProcessor.halt")(function* (e: unknown) {
        slog.error("process", { error: errorMessage(e), stack: e instanceof Error ? e.stack : undefined })
        const error = parse(e)
        if (MessageV2.ContextOverflowError.isInstance(error)) {
          ctx.needsCompaction = true
          yield* bus.publish(Session.Event.Error, { sessionID: ctx.sessionID, error })
          return
        }
        if (!ctx.assistantMessage.summary) {
          // TODO(v2): Temporary dual-write while migrating session messages to v2 events.
          if (flags.experimentalEventSystem) {
            yield* events.publish(SessionEvent.Step.Failed, {
              sessionID: ctx.sessionID,
              error: {
                type: "unknown",
                message: errorMessage(e),
              },
              timestamp: DateTime.makeUnsafe(Date.now()),
            })
          }
        }
        ctx.assistantMessage.error = error
        yield* bus.publish(Session.Event.Error, {
          sessionID: ctx.assistantMessage.sessionID,
          error: ctx.assistantMessage.error,
        })
        yield* status.set(ctx.sessionID, { type: "idle" })
      })

      const process = Effect.fn("SessionProcessor.process")(function* (streamInput: LLM.StreamInput) {
        const processStart = Date.now()
        slog.info("process", { providerID: input.model.providerID, modelID: input.model.id })
        ctx.needsCompaction = false
        ctx.shouldBreak = (yield* config.get()).experimental?.continue_loop_on_deny !== true
        streamEventCounts = {}

        return yield* Effect.gen(function* () {
          yield* Effect.gen(function* () {
            ctx.currentText = undefined
            ctx.reasoningMap = {}
            ctx.streamed = false
            yield* status.set(ctx.sessionID, { type: "busy" })
            const streamStart = Date.now()
            // H1: chain tool rounds inside a single provider invocation. The turn's
            // step budget (`agent.steps`) is consumed cumulatively across the external
            // loop through the turn-scoped carrier, so a multi-step stream cannot
            // overshoot it: each `process` call only hands the SDK the *remaining*
            // budget (`agent.steps` is optional, so an unbounded agent falls back to
            // the LLM-level default).
            const consumed = ctx.carrier?.steps ?? 0
            const remaining =
              streamInput.agent.steps === undefined
                ? streamInput.maxSteps
                : Math.max(1, streamInput.agent.steps - consumed)
            let chainedSteps = 0
            const stream = llm.stream({ ...streamInput, maxSteps: remaining })

            yield* stream.pipe(
              Stream.tap((event) => {
                if (event.type === "step-finish") chainedSteps++
                return handleEvent(event)
              }),
              Stream.takeUntil(() => ctx.needsCompaction),
              Stream.runDrain,
            )
            if (ctx.carrier) ctx.carrier.steps = consumed + chainedSteps
            slog.info("stream.drained", {
              duration: duration(streamStart),
              events: streamEventCounts,
              needsCompaction: ctx.needsCompaction,
            })
          }).pipe(
            Effect.onInterrupt(() =>
              Effect.gen(function* () {
                aborted = true
                abortCause = yield* Effect.sync(() => takeCancelCause(input.sessionID))
                if (!ctx.assistantMessage.error) {
                  yield* halt(new DOMException(abortCause ?? "Aborted", "AbortError"))
                }
              }),
            ),
            Effect.catchCauseIf(
              (cause) => !Cause.hasInterruptsOnly(cause),
              (cause) => Effect.fail(Cause.squash(cause)),
            ),
            // H8: only retry while nothing has streamed for this step. A retry
            // reopens `llm.stream` from the beginning (`ctx.currentText` is reset
            // above), so once text/tool content has been billed a transient error
            // is surfaced through `halt` below instead of restarting and re-billing
            // the prefix. The pre-first-chunk case stays retryable.
            Effect.retry({
              while: () => !ctx.streamed,
              schedule: SessionRetry.policy({
                provider: input.model.providerID,
                parse,
                set: (info) => {
                  // TODO(v2): Temporary dual-write while migrating session messages to v2 events.
                  const event = flags.experimentalEventSystem
                    ? events.publish(SessionEvent.Retried, {
                        sessionID: ctx.sessionID,
                        attempt: info.attempt,
                        error: {
                          message: info.message,
                          isRetryable: true,
                        },
                        timestamp: DateTime.makeUnsafe(Date.now()),
                      })
                    : Effect.void
                  return event.pipe(
                    Effect.andThen(
                      status.set(ctx.sessionID, {
                        type: "retry",
                        attempt: info.attempt,
                        message: info.message,
                        action: info.action,
                        next: info.next,
                      }),
                    ),
                  )
                },
              }),
            }),
            Effect.catch(halt),
            Effect.ensuring(cleanup()),
          )

          if (ctx.needsCompaction) return "compact"
          if (ctx.blocked || ctx.assistantMessage.error) return "stop"
          slog.info("process.completed", {
            duration: duration(processStart),
            blocked: ctx.blocked,
            needsCompaction: ctx.needsCompaction,
            error: !!ctx.assistantMessage.error,
          })
          return "continue"
        })
      })

      return {
        get message() {
          return ctx.assistantMessage
        },
        updateToolCall,
        completeToolCall,
        process,
      } satisfies Handle
    })

    return Service.of({ create })
  }),
)

export const defaultLayer = Layer.suspend(() =>
  layer.pipe(
    Layer.provide(Session.defaultLayer),
    Layer.provide(Snapshot.defaultLayer),
    Layer.provide(Agent.defaultLayer),
    Layer.provide(LLM.defaultLayer),
    Layer.provide(Permission.defaultLayer),
    Layer.provide(Plugin.defaultLayer),
    Layer.provide(SessionSummary.defaultLayer),
    Layer.provide(SessionStatus.defaultLayer),
    Layer.provide(Image.defaultLayer),
    Layer.provide(Bus.layer),
    Layer.provide(Config.defaultLayer),
    Layer.provide(RuntimeFlags.defaultLayer),
    Layer.provide(EventV2Bridge.defaultLayer),
    Layer.provide(Truncate.defaultLayer),
  ),
)

export * as SessionProcessor from "./processor"
