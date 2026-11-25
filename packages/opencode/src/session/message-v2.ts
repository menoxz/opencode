import { BusEvent } from "@/bus/bus-event"
import { ArtifactStore } from "@/artifact/store"
import { SessionID, MessageID, PartID } from "./schema"
import { Identifier } from "@/id/id"
import { NamedError } from "@opencode-ai/core/util/error"
import { APICallError, convertToModelMessages, LoadAPIKeyError, type ModelMessage, type UIMessage } from "ai"
import { LSP } from "@/lsp/lsp"
import { Snapshot } from "@/snapshot"
import { SyncEvent } from "../sync"
import { Database } from "@/storage/db"
import { NotFoundError } from "@/storage/storage"
import { and } from "drizzle-orm"
import { desc } from "drizzle-orm"
import { eq } from "drizzle-orm"
import { inArray } from "drizzle-orm"
import { lt } from "drizzle-orm"
import { or } from "drizzle-orm"
import { MessageTable, PartTable, SessionTable } from "./session.sql"
import { leanDiffs } from "./lean-diff"
import * as ProviderError from "@/provider/error"
import { iife } from "@/util/iife"
import { errorMessage } from "@/util/error"
import { isRecord } from "@/util/record"
import { isTransientError, isTransientStatus, transientCode } from "@/util/transient-error"
import { isMedia } from "@/util/media"
import { supportsPdfInput } from "@/document/provider-support"
import { renderTodoSnapshot, todoSnapshotOrder } from "@/tool/todo-output"
import type { SystemError } from "bun"
import type { Provider } from "@/provider/provider"
import { ModelID, ProviderID } from "@/provider/schema"
import { Effect, Schema, Types } from "effect"
import { NonNegativeInt } from "@opencode-ai/core/schema"
import * as EffectLogger from "@opencode-ai/core/effect/logger"
import { MessageError } from "./message-error"
import { AuthError, OutputLengthError } from "./message-error"
export { AuthError, OutputLengthError } from "./message-error"

/** Error shape thrown by Bun's fetch() when gzip/br decompression fails mid-stream */
interface FetchDecompressionError extends Error {
  code: "ZlibError"
  errno: number
  path: string
}

export const SYNTHETIC_ATTACHMENT_PROMPT = "Attached media from tool result:"
export { isMedia }

export const AbortedError = NamedError.create("MessageAbortedError", { message: Schema.String })
export const StructuredOutputError = NamedError.create("StructuredOutputError", {
  message: Schema.String,
  retries: NonNegativeInt,
})
export const APIError = NamedError.create("APIError", {
  message: Schema.String,
  statusCode: Schema.optional(NonNegativeInt),
  isRetryable: Schema.Boolean,
  responseHeaders: Schema.optional(Schema.Record(Schema.String, Schema.String)),
  responseBody: Schema.optional(Schema.String),
  metadata: Schema.optional(Schema.Record(Schema.String, Schema.String)),
})
export type APIError = Schema.Schema.Type<typeof APIError.Schema>
export const ContextOverflowError = NamedError.create("ContextOverflowError", {
  message: Schema.String,
  responseBody: Schema.optional(Schema.String),
})

export class OutputFormatText extends Schema.Class<OutputFormatText>("OutputFormatText")({
  type: Schema.Literal("text"),
}) {}

export class OutputFormatJsonSchema extends Schema.Class<OutputFormatJsonSchema>("OutputFormatJsonSchema")({
  type: Schema.Literal("json_schema"),
  schema: Schema.Record(Schema.String, Schema.Any).annotate({ identifier: "JSONSchema" }),
  retryCount: NonNegativeInt.pipe(Schema.optional, Schema.withDecodingDefault(Effect.succeed(2))),
}) {}

export const Format = Schema.Union([OutputFormatText, OutputFormatJsonSchema]).annotate({
  discriminator: "type",
  identifier: "OutputFormat",
})
export type OutputFormat = Schema.Schema.Type<typeof Format>

const partBase = {
  id: PartID,
  sessionID: SessionID,
  messageID: MessageID,
}

export const SnapshotPart = Schema.Struct({
  ...partBase,
  type: Schema.Literal("snapshot"),
  snapshot: Schema.String,
}).annotate({ identifier: "SnapshotPart" })
export type SnapshotPart = Types.DeepMutable<Schema.Schema.Type<typeof SnapshotPart>>

export const PatchPart = Schema.Struct({
  ...partBase,
  type: Schema.Literal("patch"),
  hash: Schema.String,
  files: Schema.Array(Schema.String),
}).annotate({ identifier: "PatchPart" })
export type PatchPart = Types.DeepMutable<Schema.Schema.Type<typeof PatchPart>>

export const TextPart = Schema.Struct({
  ...partBase,
  type: Schema.Literal("text"),
  text: Schema.String,
  synthetic: Schema.optional(Schema.Boolean),
  ignored: Schema.optional(Schema.Boolean),
  time: Schema.optional(
    Schema.Struct({
      start: NonNegativeInt,
      end: Schema.optional(NonNegativeInt),
    }),
  ),
  metadata: Schema.optional(Schema.Record(Schema.String, Schema.Any)),
}).annotate({ identifier: "TextPart" })
export type TextPart = Types.DeepMutable<Schema.Schema.Type<typeof TextPart>>

export const ReasoningPart = Schema.Struct({
  ...partBase,
  type: Schema.Literal("reasoning"),
  text: Schema.String,
  metadata: Schema.optional(Schema.Record(Schema.String, Schema.Any)),
  time: Schema.Struct({
    start: NonNegativeInt,
    end: Schema.optional(NonNegativeInt),
  }),
}).annotate({ identifier: "ReasoningPart" })
export type ReasoningPart = Types.DeepMutable<Schema.Schema.Type<typeof ReasoningPart>>

const filePartSourceBase = {
  text: Schema.Struct({
    value: Schema.String,
    start: Schema.Finite,
    end: Schema.Finite,
  }).annotate({ identifier: "FilePartSourceText" }),
}

export const FileSource = Schema.Struct({
  ...filePartSourceBase,
  type: Schema.Literal("file"),
  path: Schema.String,
}).annotate({ identifier: "FileSource" })

export const SymbolSource = Schema.Struct({
  ...filePartSourceBase,
  type: Schema.Literal("symbol"),
  path: Schema.String,
  range: LSP.Range,
  name: Schema.String,
  kind: NonNegativeInt,
}).annotate({ identifier: "SymbolSource" })

export const ResourceSource = Schema.Struct({
  ...filePartSourceBase,
  type: Schema.Literal("resource"),
  clientName: Schema.String,
  uri: Schema.String,
}).annotate({ identifier: "ResourceSource" })

export const FilePartSource = Schema.Union([FileSource, SymbolSource, ResourceSource]).annotate({
  discriminator: "type",
  identifier: "FilePartSource",
})

export const FilePart = Schema.Struct({
  ...partBase,
  type: Schema.Literal("file"),
  mime: Schema.String,
  filename: Schema.optional(Schema.String),
  url: Schema.String,
  source: Schema.optional(FilePartSource),
}).annotate({ identifier: "FilePart" })
export type FilePart = Types.DeepMutable<Schema.Schema.Type<typeof FilePart>>

export const AgentPart = Schema.Struct({
  ...partBase,
  type: Schema.Literal("agent"),
  name: Schema.String,
  source: Schema.optional(
    Schema.Struct({
      value: Schema.String,
      start: NonNegativeInt,
      end: NonNegativeInt,
    }),
  ),
}).annotate({ identifier: "AgentPart" })
export type AgentPart = Types.DeepMutable<Schema.Schema.Type<typeof AgentPart>>

export const CompactionPart = Schema.Struct({
  ...partBase,
  type: Schema.Literal("compaction"),
  auto: Schema.Boolean,
  // True when the compaction was requested by the agent mid-turn rather than by
  // the user or the threshold: such a compaction must hand a continue message
  // back to the run, or the agent silently drops the turn it was working on.
  autocontinue: Schema.optional(Schema.Boolean),
  overflow: Schema.optional(Schema.Boolean),
  tail_start_id: Schema.optional(MessageID),
}).annotate({ identifier: "CompactionPart" })
export type CompactionPart = Types.DeepMutable<Schema.Schema.Type<typeof CompactionPart>>

export const SubtaskPart = Schema.Struct({
  ...partBase,
  type: Schema.Literal("subtask"),
  prompt: Schema.String,
  description: Schema.String,
  agent: Schema.String,
  model: Schema.optional(
    Schema.Struct({
      providerID: ProviderID,
      modelID: ModelID,
    }),
  ),
  command: Schema.optional(Schema.String),
}).annotate({ identifier: "SubtaskPart" })
export type SubtaskPart = Types.DeepMutable<Schema.Schema.Type<typeof SubtaskPart>>

export const RetryPart = Schema.Struct({
  ...partBase,
  type: Schema.Literal("retry"),
  attempt: NonNegativeInt,
  error: APIError.EffectSchema,
  time: Schema.Struct({
    created: NonNegativeInt,
  }),
}).annotate({ identifier: "RetryPart" })
export type RetryPart = Omit<Types.DeepMutable<Schema.Schema.Type<typeof RetryPart>>, "error"> & {
  error: APIError
}

export const StepStartPart = Schema.Struct({
  ...partBase,
  type: Schema.Literal("step-start"),
  snapshot: Schema.optional(Schema.String),
}).annotate({ identifier: "StepStartPart" })
export type StepStartPart = Types.DeepMutable<Schema.Schema.Type<typeof StepStartPart>>

export const StepFinishPart = Schema.Struct({
  ...partBase,
  type: Schema.Literal("step-finish"),
  reason: Schema.String,
  snapshot: Schema.optional(Schema.String),
  cost: Schema.Finite,
  tokens: Schema.Struct({
    total: Schema.optional(Schema.Finite),
    input: Schema.Finite,
    output: Schema.Finite,
    reasoning: Schema.Finite,
    cache: Schema.Struct({
      read: Schema.Finite,
      write: Schema.Finite,
    }),
  }),
}).annotate({ identifier: "StepFinishPart" })
export type StepFinishPart = Types.DeepMutable<Schema.Schema.Type<typeof StepFinishPart>>

export const ToolStatePending = Schema.Struct({
  status: Schema.Literal("pending"),
  input: Schema.Record(Schema.String, Schema.Any),
  raw: Schema.String,
}).annotate({ identifier: "ToolStatePending" })
export type ToolStatePending = Types.DeepMutable<Schema.Schema.Type<typeof ToolStatePending>>

export const ToolStateRunning = Schema.Struct({
  status: Schema.Literal("running"),
  input: Schema.Record(Schema.String, Schema.Any),
  title: Schema.optional(Schema.String),
  metadata: Schema.optional(Schema.Record(Schema.String, Schema.Any)),
  time: Schema.Struct({
    start: NonNegativeInt,
  }),
}).annotate({ identifier: "ToolStateRunning" })
export type ToolStateRunning = Types.DeepMutable<Schema.Schema.Type<typeof ToolStateRunning>>

export const ToolStateCompleted = Schema.Struct({
  status: Schema.Literal("completed"),
  input: Schema.Record(Schema.String, Schema.Any),
  output: Schema.String,
  title: Schema.String,
  metadata: Schema.Record(Schema.String, Schema.Any),
  time: Schema.Struct({
    start: NonNegativeInt,
    end: NonNegativeInt,
    compacted: Schema.optional(NonNegativeInt),
  }),
  attachments: Schema.optional(Schema.Array(FilePart)),
}).annotate({ identifier: "ToolStateCompleted" })
export type ToolStateCompleted = Types.DeepMutable<Schema.Schema.Type<typeof ToolStateCompleted>>

function truncateToolOutput(text: string, maxChars?: number) {
  if (!maxChars || text.length <= maxChars) return text
  const omitted = text.length - maxChars
  return `${text.slice(0, maxChars)}\n[Tool output truncated for compaction: omitted ${omitted} chars]`
}

// Older chain-of-thought bloats every request once a session runs long, but the
// field itself must stay present: DeepSeek answers 400 when a prior assistant
// turn carries no `reasoning_content`. Keep a head and a tail (plan and
// conclusion) and mark the cut, so the reasoning stays non-empty and replayed.
function truncateReasoning(text: string, maxChars: number) {
  if (maxChars <= 0 || text.length <= maxChars) return text
  const half = Math.floor(maxChars / 2)
  const head = text.slice(0, half)
  const tail = text.slice(text.length - half)
  return `${head}\n[Historical reasoning compacted: omitted ${text.length - head.length - tail.length} chars]\n${tail}`
}

type ReplayToolInputsMode = "full" | "summary" | "off"
type ReplayToolOutputsMode = "full" | "summary" | "off"
type ReplayReasoningMode = "on" | "off"
const RECENT_TOOL_TURNS_IN_FULL = 2
// Only read-only tools have their old inputs dropped from the replayed context.
// Every other tool carries a literal payload (shell command, patch body, file
// content, todo list) that the model reproduces verbatim from its own history.
// turn_plan and edit_objective carry no payload the model reproduces: the harness
// re-injects the live plan and the task contract every turn, so their superseded
// inputs are safe to elide exactly like a read-only tool's. todowrite is NOT
// listed: its current list still steers the work, and superseded ones are already
// reduced by the supersededTodo path below.
const SUMMARIZABLE_TOOL_INPUTS = new Set([
  "read",
  "glob",
  "grep",
  "repo_overview",
  "session_context",
  "session_info",
  "turn_plan",
  "edit_objective",
])

function toolResultReference(part: ToolPart) {
  const candidates = ["filePath", "path", "url", "uri"]
  for (const key of candidates) {
    const value = part.state.input[key]
    if (typeof value === "string" && value) return value
  }
  return part.callID
}

function todoSnapshot(part: ToolPart) {
  if (part.tool !== "todowrite" || part.state.status !== "completed" || part.state.time.compacted) return
  const snapshot = renderTodoSnapshot(part.state.metadata)
  const order = todoSnapshotOrder(part.state.metadata)
  const label = order ? `[TODO state scope=${order.scope} sequence=${order.sequence}; highest sequence in this scope is newest]` : "[TODO state]"
  return snapshot === undefined ? undefined : `${label}\n${snapshot}`
}

function summarizeToolOutput(part: ToolPart, outputText: string, attachments: FilePart[], mode: ReplayToolOutputsMode) {
  if (mode === "full") return outputText
  const reference = toolResultReference(part)
  if (mode === "off") {
    return [`[Historical tool result omitted]`, `tool: ${part.tool}`, `reference: ${reference}`].join("\n")
  }
  if (part.state.status === "completed" && !part.state.time.compacted) {
    const terminal = part.state.metadata?.terminalOutput
    if (terminal?.version === 1 && typeof terminal.summary === "string") return terminal.summary
  }
  const lines = outputText === "" ? 0 : outputText.split("\n").length
  const bytes = Buffer.byteLength(outputText, "utf-8")
  const window = [
    typeof part.state.input.offset === "number" ? `offset=${part.state.input.offset}` : undefined,
    typeof part.state.input.limit === "number" ? `limit=${part.state.input.limit}` : undefined,
  ].filter((value): value is string => !!value)
  return [
    `[Historical tool result summary]`,
    `tool: ${part.tool}`,
    `reference: ${reference}`,
    ...(window.length ? [`window: ${window.join(" ")}`] : []),
    `metrics: chars=${outputText.length} lines=${lines} bytes=${bytes} attachments=${attachments.length}`,
  ].join("\n")
}

// Newest full output kept per distinct reference (file, url) beyond the recent
// window. Summarising every older output evicts a file the model is still
// working on, so it fetches it again — which evicts the previous one. Measured
// livelock: 167 tool calls in 15 minutes for 57 distinct outputs, cycling over
// three files. Duplicates are where the saving actually is; the newest copy of
// each reference is what the model needs to stop asking.
const PINNED_TOOL_REFERENCES = 8
// Pinning prevents read livelocks, but replaying several 400–650 KB reads in
// full defeated compaction and immediately triggered provider HTTP 413 errors.
const PINNED_TOOL_OUTPUT_MAX_CHARS = 64_000

function pinnedToolCallIDs(input: WithParts[], summarized: Set<string>, enabled: boolean) {
  const pinned = new Set<string>()
  if (!enabled || summarized.size === 0) return pinned
  const seen = new Set<string>()
  // Scan the frozen (summarized) region only. A pin set that also read the newest
  // messages made an already-cached historical turn re-render as soon as the tail
  // re-read one of its files (full copy -> summary): the provider then re-billed
  // everything from that turn on. Reading only the frozen region keeps a message's
  // rendering byte-identical until the next block jump. The cost is a temporary
  // duplicate: until the jump, the frozen pin and the newer full copy coexist.
  for (const msg of [...input].reverse()) {
    if (msg.info.role !== "assistant") continue
    if (!summarized.has(msg.info.id)) continue
    for (const part of [...msg.parts].reverse()) {
      if (part.type !== "tool" || part.state.status !== "completed") continue
      // A read-ledger stub carries no bytes: pinning it would pin the very
      // message that tells the model to scroll back to bytes we dropped.
      if (part.state.metadata?.unchanged === true) continue
      if (part.state.output.length > PINNED_TOOL_OUTPUT_MAX_CHARS) continue
      const reference = toolResultReference(part)
      if (seen.has(reference)) continue
      seen.add(reference)
      pinned.add(part.callID)
      if (pinned.size >= PINNED_TOOL_REFERENCES) return pinned
    }
  }
  return pinned
}

// How a message renders must not depend on how far it now sits from the end of
// the conversation. Providers cache a prompt prefix byte for byte, and the cache
// breakpoints sit on the last messages — precisely where a sliding summary
// boundary rewrites history. Every turn then invalidated the block the previous
// turn had just cached: measured at 202k tokens re-sent at full price per turn
// ($1.05) where a cache hit costs $0.15, 134 such turns in one session.
//
// The boundary therefore advances in blocks. Between two jumps every message
// renders identically, so the cached prefix keeps growing; one turn out of
// SUMMARY_BOUNDARY_STEP pays a rewrite, and a session shorter than that never
// summarizes at all.
const SUMMARY_BOUNDARY_STEP = 20

function summarizedMessageIDs(
  input: WithParts[],
  summarizes: boolean,
  carries: (msg: WithParts) => boolean,
  step: number,
) {
  if (!summarizes) return new Set<string>()
  const turns = input.filter((msg) => msg.info.role === "assistant" && carries(msg)).map((msg) => msg.info.id)
  const eligible = Math.max(0, turns.length - RECENT_TOOL_TURNS_IN_FULL)
  const frozen = Math.floor(eligible / step) * step
  return new Set(turns.slice(0, frozen))
}

function summarizedToolOutputMessageIDs(input: WithParts[], replayToolOutputs: ReplayToolOutputsMode, step: number) {
  return summarizedMessageIDs(
    input,
    replayToolOutputs !== "full",
    (msg) => msg.parts.some((part) => part.type === "tool" && part.state.status === "completed"),
    step,
  )
}

function summarizedToolInputMessageIDs(input: WithParts[], replayToolInputs: ReplayToolInputsMode, step: number) {
  return summarizedMessageIDs(
    input,
    replayToolInputs !== "full",
    (msg) => msg.parts.some((part) => part.type === "tool"),
    step,
  )
}

function summarizeToolInput(input: Record<string, any>, mode: ReplayToolInputsMode, tool: string) {
  if (mode === "full" || !SUMMARIZABLE_TOOL_INPUTS.has(tool)) return input
  // Any in-context rendering of an old read-only tool input that still carries
  // real content is reproduced verbatim by the model. Measured twice: first it
  // copied a truncated string, then it copied the structural elision marker
  // itself — emitting `{__elided: "string", head: "…"}` as a real grep pattern,
  // which errored the tool and crashed the TUI. Drop the input entirely; the
  // output summary already names the file it refers to.
  return { omitted: true, tool_input: "historical" }
}

export const ToolStateError = Schema.Struct({
  status: Schema.Literal("error"),
  input: Schema.Record(Schema.String, Schema.Any),
  error: Schema.String,
  metadata: Schema.optional(Schema.Record(Schema.String, Schema.Any)),
  time: Schema.Struct({
    start: NonNegativeInt,
    end: NonNegativeInt,
  }),
}).annotate({ identifier: "ToolStateError" })
export type ToolStateError = Types.DeepMutable<Schema.Schema.Type<typeof ToolStateError>>

export const ToolState = Schema.Union([
  ToolStatePending,
  ToolStateRunning,
  ToolStateCompleted,
  ToolStateError,
]).annotate({
  discriminator: "status",
  identifier: "ToolState",
})
export type ToolState = ToolStatePending | ToolStateRunning | ToolStateCompleted | ToolStateError

export const ToolPart = Schema.Struct({
  ...partBase,
  type: Schema.Literal("tool"),
  callID: Schema.String,
  tool: Schema.String,
  state: ToolState,
  metadata: Schema.optional(Schema.Record(Schema.String, Schema.Any)),
  // Window during which the model generated this call's arguments. Tool-call
  // arguments are completion tokens but have no text/reasoning part, so without
  // this the token-speed readout would divide them by an unrelated (much
  // shorter) generation window and show an absurd rate.
  time: Schema.optional(
    Schema.Struct({
      start: NonNegativeInt,
      end: Schema.optional(NonNegativeInt),
    }),
  ),
}).annotate({ identifier: "ToolPart" })
export type ToolPart = Omit<Types.DeepMutable<Schema.Schema.Type<typeof ToolPart>>, "state"> & {
  state: ToolState
}

const messageBase = {
  id: MessageID,
  sessionID: SessionID,
}

export const User = Schema.Struct({
  ...messageBase,
  role: Schema.Literal("user"),
  time: Schema.Struct({
    created: NonNegativeInt,
  }),
  format: Schema.optional(Format),
  summary: Schema.optional(
    Schema.Struct({
      title: Schema.optional(Schema.String),
      body: Schema.optional(Schema.String),
      diffs: Schema.Array(Snapshot.FileDiff),
    }),
  ),
  agent: Schema.String,
  model: Schema.Struct({
    providerID: ProviderID,
    modelID: ModelID,
    variant: Schema.optional(Schema.String),
  }),
  system: Schema.optional(Schema.String),
  tools: Schema.optional(Schema.Record(Schema.String, Schema.Boolean)),
}).annotate({ identifier: "UserMessage" })
export type User = Types.DeepMutable<Schema.Schema.Type<typeof User>>

export const Part = Schema.Union([
  TextPart,
  SubtaskPart,
  ReasoningPart,
  FilePart,
  ToolPart,
  StepStartPart,
  StepFinishPart,
  SnapshotPart,
  PatchPart,
  AgentPart,
  RetryPart,
  CompactionPart,
]).annotate({ discriminator: "type", identifier: "Part" })
export type Part =
  | TextPart
  | SubtaskPart
  | ReasoningPart
  | FilePart
  | ToolPart
  | StepStartPart
  | StepFinishPart
  | SnapshotPart
  | PatchPart
  | AgentPart
  | RetryPart
  | CompactionPart

const AssistantErrorSchema = Schema.Union([
  ...MessageError.Shared,
  AbortedError.EffectSchema,
  StructuredOutputError.EffectSchema,
  ContextOverflowError.EffectSchema,
  APIError.EffectSchema,
]).annotate({ discriminator: "name" })
type AssistantError = Schema.Schema.Type<typeof AssistantErrorSchema>

// ── Prompt input schemas ─────────────────────────────────────────────────────
//
// Consumers of `SessionPrompt.PromptInput.parts` send part drafts without the
// ambient IDs (`messageID`, `sessionID`) that live on stored parts, and may
// omit `id` to let the server allocate one.  These Schema-Struct variants
// carry that shape so prompt decoding can accept drafts without stored IDs.

export const TextPartInput = Schema.Struct({
  id: Schema.optional(PartID),
  type: Schema.Literal("text"),
  text: Schema.String,
  synthetic: Schema.optional(Schema.Boolean),
  ignored: Schema.optional(Schema.Boolean),
  time: Schema.optional(
    Schema.Struct({
      start: NonNegativeInt,
      end: Schema.optional(NonNegativeInt),
    }),
  ),
  metadata: Schema.optional(Schema.Record(Schema.String, Schema.Any)),
}).annotate({ identifier: "TextPartInput" })
export type TextPartInput = Types.DeepMutable<Schema.Schema.Type<typeof TextPartInput>>

export const FilePartInput = Schema.Struct({
  id: Schema.optional(PartID),
  type: Schema.Literal("file"),
  mime: Schema.String,
  filename: Schema.optional(Schema.String),
  url: Schema.String,
  source: Schema.optional(FilePartSource),
}).annotate({ identifier: "FilePartInput" })
export type FilePartInput = Types.DeepMutable<Schema.Schema.Type<typeof FilePartInput>>

export const AgentPartInput = Schema.Struct({
  id: Schema.optional(PartID),
  type: Schema.Literal("agent"),
  name: Schema.String,
  source: Schema.optional(
    Schema.Struct({
      value: Schema.String,
      start: NonNegativeInt,
      end: NonNegativeInt,
    }),
  ),
}).annotate({ identifier: "AgentPartInput" })
export type AgentPartInput = Types.DeepMutable<Schema.Schema.Type<typeof AgentPartInput>>

export const SubtaskPartInput = Schema.Struct({
  id: Schema.optional(PartID),
  type: Schema.Literal("subtask"),
  prompt: Schema.String,
  description: Schema.String,
  agent: Schema.String,
  model: Schema.optional(
    Schema.Struct({
      providerID: ProviderID,
      modelID: ModelID,
    }),
  ),
  command: Schema.optional(Schema.String),
}).annotate({ identifier: "SubtaskPartInput" })
export type SubtaskPartInput = Types.DeepMutable<Schema.Schema.Type<typeof SubtaskPartInput>>

export const Assistant = Schema.Struct({
  ...messageBase,
  role: Schema.Literal("assistant"),
  time: Schema.Struct({
    created: NonNegativeInt,
    completed: Schema.optional(NonNegativeInt),
  }),
  error: Schema.optional(AssistantErrorSchema),
  parentID: MessageID,
  modelID: ModelID,
  providerID: ProviderID,
  /**
   * @deprecated
   */
  mode: Schema.String,
  agent: Schema.String,
  path: Schema.Struct({
    cwd: Schema.String,
    root: Schema.String,
  }),
  summary: Schema.optional(Schema.Boolean),
  cost: Schema.Finite,
  tokens: Schema.Struct({
    total: Schema.optional(Schema.Finite),
    input: Schema.Finite,
    output: Schema.Finite,
    reasoning: Schema.Finite,
    cache: Schema.Struct({
      read: Schema.Finite,
      write: Schema.Finite,
    }),
  }),
  structured: Schema.optional(Schema.Any),
  variant: Schema.optional(Schema.String),
  finish: Schema.optional(Schema.String),
}).annotate({ identifier: "AssistantMessage" })
export type Assistant = Omit<Types.DeepMutable<Schema.Schema.Type<typeof Assistant>>, "error"> & {
  error?: AssistantError
}

export const Info = Schema.Union([User, Assistant]).annotate({ discriminator: "role", identifier: "Message" })
export type Info = User | Assistant

const UpdatedEventSchema = Schema.Struct({
  sessionID: SessionID,
  info: Info,
})

const RemovedEventSchema = Schema.Struct({
  sessionID: SessionID,
  messageID: MessageID,
})

const PartUpdatedEventSchema = Schema.Struct({
  sessionID: SessionID,
  part: Part,
  time: NonNegativeInt,
})

const PartRemovedEventSchema = Schema.Struct({
  sessionID: SessionID,
  messageID: MessageID,
  partID: PartID,
})

export const Event = {
  Updated: SyncEvent.define({
    type: "message.updated",
    version: 1,
    aggregate: "sessionID",
    schema: UpdatedEventSchema,
  }),
  Removed: SyncEvent.define({
    type: "message.removed",
    version: 1,
    aggregate: "sessionID",
    schema: RemovedEventSchema,
  }),
  PartUpdated: SyncEvent.define({
    type: "message.part.updated",
    version: 1,
    aggregate: "sessionID",
    schema: PartUpdatedEventSchema,
  }),
  PartDelta: BusEvent.define(
    "message.part.delta",
    Schema.Struct({
      sessionID: SessionID,
      messageID: MessageID,
      partID: PartID,
      field: Schema.String,
      delta: Schema.String,
    }),
  ),
  PartRemoved: SyncEvent.define({
    type: "message.part.removed",
    version: 1,
    aggregate: "sessionID",
    schema: PartRemovedEventSchema,
  }),
}

export const WithParts = Schema.Struct({
  info: Info,
  parts: Schema.Array(Part),
})
export type WithParts = {
  info: Info
  parts: Part[]
}

const Cursor = Schema.Struct({
  id: MessageID,
  time: Schema.Finite.check(Schema.isGreaterThanOrEqualTo(0)),
})
type Cursor = typeof Cursor.Type

const decodeCursor = Schema.decodeUnknownSync(Cursor)

export const cursor = {
  encode(input: Cursor) {
    return Buffer.from(JSON.stringify(input)).toString("base64url")
  },
  decode(input: string) {
    return decodeCursor(JSON.parse(Buffer.from(input, "base64url").toString("utf8")))
  },
}

/**
 * Un message renvoyé à un client ne garde que les statistiques de ses diffs (voir `./lean-diff`) :
 * la coupure est faite ici, à la lecture, donc les messages déjà écrits en base avec leurs patches
 * ne les renvoient plus. Le patch complet reste dans le Storage (`session_diff`) pour le
 * visualiseur de diff.
 */
const leanInfo = (value: Info): Info => {
  if (value.role !== "user") return value
  const summary = value.summary
  if (!summary?.diffs?.length) return value
  return { ...value, summary: { ...summary, diffs: leanDiffs(summary.diffs) ?? summary.diffs } }
}

const info = (row: typeof MessageTable.$inferSelect) =>
  leanInfo({
    ...row.data,
    id: row.id,
    sessionID: row.session_id,
  } as Info)

const part = (row: typeof PartTable.$inferSelect) =>
  ({
    ...row.data,
    id: row.id,
    sessionID: row.session_id,
    messageID: row.message_id,
  }) as Part

const older = (row: Cursor) =>
  or(lt(MessageTable.time_created, row.time), and(eq(MessageTable.time_created, row.time), lt(MessageTable.id, row.id)))

function hydrate(rows: (typeof MessageTable.$inferSelect)[]) {
  const ids = rows.map((row) => row.id)
  const partByMessage = new Map<string, Part[]>()
  if (ids.length > 0) {
    const partRows = Database.use((db) =>
      db
        .select()
        .from(PartTable)
        .where(inArray(PartTable.message_id, ids))
        .orderBy(PartTable.message_id, PartTable.id)
        .all(),
    )
    for (const row of partRows) {
      const next = part(row)
      const list = partByMessage.get(row.message_id)
      if (list) list.push(next)
      else partByMessage.set(row.message_id, [next])
    }
  }

  return rows.map((row) => ({
    info: info(row),
    parts: partByMessage.get(row.id) ?? [],
  }))
}

function providerMeta(metadata: Record<string, any> | undefined) {
  if (!metadata) return undefined
  const { providerExecuted: _, ...rest } = metadata
  return Object.keys(rest).length > 0 ? rest : undefined
}

// DeepSeek thinking mode carries the chain-of-thought in a top-level
// `reasoning_content` field, and for requests that declare `tools` the field
// must be passed back for every prior assistant turn or the API answers 400
// ("The reasoning_content in the thinking mode must be passed back to the
// API"). The measured rollout profile disables reasoning replay to save tokens,
// which would drop the field and break the whole request, so reasoning replay is
// forced on for models that round-trip it.
const requiresReasoningReplay = (model: Provider.Model) => {
  const interleaved = model.capabilities.interleaved
  return typeof interleaved === "object" && interleaved.field === "reasoning_content"
}

export const toModelMessagesEffect = Effect.fnUntraced(function* (
  input: WithParts[],
  model: Provider.Model,
  options?: {
    stripMedia?: boolean
    toolOutputMaxChars?: number
    replayToolInputs?: ReplayToolInputsMode
    replayToolOutputs?: ReplayToolOutputsMode
    replayReasoning?: ReplayReasoningMode
    reasoningMaxChars?: number
    reasoningKeepRecent?: number
    summaryBoundaryStep?: number
  },
) {
  const result: UIMessage[] = []
  const toolNames = new Set<string>()
  const replayToolInputs = options?.replayToolInputs ?? "full"
  const replayToolOutputs = options?.replayToolOutputs ?? "full"
  const replayReasoning = requiresReasoningReplay(model) ? "on" : options?.replayReasoning
  const reasoningMaxChars = options?.reasoningMaxChars ?? 0
  const reasoningKeepRecent = options?.reasoningKeepRecent ?? 1
  const summaryBoundaryStep = options?.summaryBoundaryStep ?? SUMMARY_BOUNDARY_STEP
  // Only the most recent assistant turns keep their chain-of-thought verbatim;
  // older reasoning is capped but never dropped, so the field DeepSeek requires
  // stays present on every prior assistant turn.
  // Tail-dependent by design, and the exception is measured (2026-11-25, session
  // DEXP: 34 such flips over 144 calls): the last `reasoningKeepRecent` assistant
  // messages keep their chain-of-thought verbatim, so the previous turn's last
  // message flips full -> capped when a new turn arrives. The flip re-bills
  // ~1-1.5 k chars per turn; quantizing it to the block boundary would instead
  // keep up to 19 extra full reasoning texts (~6 k tokens) in every prompt —
  // strictly worse for the provider prefill this cache protects.
  const fullReasoningIDs = new Set(
    (reasoningKeepRecent > 0
      ? input.filter((entry) => entry.info.role === "assistant").slice(-reasoningKeepRecent)
      : []
    ).map((entry) => entry.info.id),
  )
  const summarizedToolTurns = summarizedToolOutputMessageIDs(input, replayToolOutputs, summaryBoundaryStep)
  const pinnedToolCalls = pinnedToolCallIDs(input, summarizedToolTurns, replayToolOutputs === "summary")
  const summarizedToolInputTurns = summarizedToolInputMessageIDs(input, replayToolInputs, summaryBoundaryStep)
  // Reuse the existing block boundary: do not rewrite a cached prefix on every
  // TODO update. Only supersede old payloads when a complete newer state remains.
  const latestTodo = new Map<string, ToolPart>()
  if (replayToolOutputs === "summary") {
    // Frozen region only, for the same reason as the pin set: taking the newest
    // TODO update from the tail superseded an already-cached historical update
    // on every new todo, re-rendering (and re-billing) the conversation from that
    // old turn on. Supersession now moves only when the block boundary does.
    for (const msg of input) {
      if (msg.info.role !== "assistant" || (msg.info.error && !AbortedError.isInstance(msg.info.error))) continue
      if (!summarizedToolTurns.has(msg.info.id)) continue
      for (const part of msg.parts) {
        if (part.type !== "tool" || part.state.status !== "completed" || todoSnapshot(part) === undefined) continue
        const previous = latestTodo.get(msg.info.sessionID)
        const oldOrder = previous?.state.status === "completed" ? todoSnapshotOrder(previous.state.metadata) : undefined
        const order = todoSnapshotOrder(part.state.metadata)
        if (order && oldOrder && order.scope === oldOrder.scope && order.sequence < oldOrder.sequence) continue
        latestTodo.set(msg.info.sessionID, part)
      }
    }
  }
  // Track media from tool results that need to be injected as user messages
  // for providers that don't support that media type in tool results.
  //
  // OpenAI-compatible APIs only support string content in tool results, so we need
  // to extract media and inject as user messages. Some SDKs only support a subset
  // of media in tool results; e.g. Bedrock supports images but not PDFs there.
  //
  // Only apply this workaround if the model actually supports that media input -
  // otherwise unsupportedParts() will turn it into a user-visible error.
  const supportsMediaInToolResult = (attachment: { mime: string }) => {
    if (model.api.npm === "@ai-sdk/anthropic") return true
    if (model.api.npm === "@ai-sdk/openai") return true
    if (model.api.npm === "@ai-sdk/amazon-bedrock") return attachment.mime.startsWith("image/")
    if (model.api.npm === "@ai-sdk/xai") return attachment.mime.startsWith("image/")
    if (model.api.npm === "@ai-sdk/google-vertex/anthropic") return true
    if (model.api.npm === "@ai-sdk/google") {
      const id = model.api.id.toLowerCase()
      return id.includes("gemini-3") && !id.includes("gemini-2")
    }
    return false
  }

  const toModelOutput = (options: { toolCallId: string; input: unknown; output: unknown }) => {
    const output = options.output
    if (typeof output === "string") {
      return { type: "text", value: output }
    }

    if (typeof output === "object") {
      const outputObject = output as {
        text: string
        attachments?: Array<{ mime: string; url: string }>
      }
      const attachments = (outputObject.attachments ?? []).filter((attachment) => {
        return attachment.url.startsWith("data:") && attachment.url.includes(",")
      })

      return {
        type: "content",
        value: [
          ...(outputObject.text ? [{ type: "text", text: outputObject.text }] : []),
          ...attachments.map((attachment) => ({
            type: "media",
            mediaType: attachment.mime,
            data: iife(() => {
              const commaIndex = attachment.url.indexOf(",")
              return commaIndex === -1 ? attachment.url : attachment.url.slice(commaIndex + 1)
            }),
          })),
        ],
      }
    }

    return { type: "json", value: output as never }
  }

  for (const msg of input) {
    if (msg.parts.length === 0) continue

    if (msg.info.role === "user") {
      const userMessage: UIMessage = {
        id: msg.info.id,
        role: "user",
        parts: [],
      }
      for (const part of msg.parts) {
        // User message parts should never be empty
        if (part.type === "text" && !part.ignored && part.text !== "")
          userMessage.parts.push({
            type: "text",
            text: part.text,
          })
        // text/plain and directory files are converted into text parts, ignore them
        if (part.type === "file" && part.mime !== "text/plain" && part.mime !== "application/x-directory") {
          if ((options?.stripMedia && isMedia(part.mime)) || (part.mime === "application/pdf" && !supportsPdfInput(model))) {
            userMessage.parts.push({
              type: "text",
              text: `[Attached ${part.mime}: ${part.filename ?? "file"}]`,
            })
          } else {
            const url = ArtifactStore.isReference(part.url)
              ? yield* Effect.promise(() => ArtifactStore.toDataUrl(part.url))
              : part.url
            userMessage.parts.push({
              type: "file",
              url,
              mediaType: part.mime,
              filename: part.filename,
            })
          }
        }

        if (part.type === "compaction") {
          userMessage.parts.push({
            type: "text",
            text: "What did we do so far?",
          })
        }
        if (part.type === "subtask") {
          userMessage.parts.push({
            type: "text",
            text: "The following tool was executed by the user",
          })
        }
      }
      if (userMessage.parts.length > 0) result.push(userMessage)
    }

    if (msg.info.role === "assistant") {
      const differentModel = `${model.providerID}/${model.id}` !== `${msg.info.providerID}/${msg.info.modelID}`
      const media: Array<{ mime: string; url: string; filename?: string }> = []

      if (
        msg.info.error &&
        !(
          AbortedError.isInstance(msg.info.error) &&
          msg.parts.some((part) => part.type !== "step-start" && part.type !== "reasoning")
        )
      ) {
        continue
      }
      const assistantMessage: UIMessage = {
        id: msg.info.id,
        role: "assistant",
        parts: [],
      }
      // Anthropic adaptive thinking can persist assistant turns like:
      // step-start, reasoning(signature), text(""), step-start,
      // reasoning(signature). The empty text part is a structural separator,
      // but it does not carry the signature metadata itself. Dropping it shifts
      // signed thinking positions after step-start splitting/provider regrouping;
      // keeping it as "" is filtered by the AI SDK and rejected by Anthropic.
      // It is unclear whether this shape originates in our stream processing,
      // a proxy, or a lower-level library, but preserving a non-empty separator
      // here is the only safe replay point we have.
      // Use a single space so the separator survives replay without changing
      // the neighboring signed reasoning blocks.
      const hasSignedReasoning = msg.parts.some((part) => {
        if (part.type !== "reasoning") return false
        return part.metadata?.anthropic?.signature != null
      })
      for (const part of msg.parts) {
        // Une part `ignored` est une trace d'affichage, jamais du contexte : côté utilisateur la
        // règle existe depuis toujours (`!part.ignored`), pas côté assistant. La trace des gardes y
        // est passée en 2.4.58 : elle repartait donc au modèle avec ses métadonnées
        // `{injection, firings}` en `providerMetadata`, et la passerelle opencode-go rejetait la
        // requête (« The messages do not match the ModelMessage[] schema »). Mesuré le 2026-11-17 :
        // 6 sessions cassées à la seconde où une part de garde assistant entrait dans l'historique.
        if (part.type === "text" && !part.ignored) {
          const text = part.text === "" && hasSignedReasoning ? " " : part.text
          assistantMessage.parts.push({
            type: "text",
            text,
            ...(differentModel ? {} : { providerMetadata: part.metadata }),
          })
        }
        if (part.type === "step-start")
          assistantMessage.parts.push({
            type: "step-start",
          })
        if (part.type === "tool") {
          toolNames.add(part.tool)
          const toolInputReplayMode = summarizedToolInputTurns.has(msg.info.id) ? replayToolInputs : "full"
          if (part.state.status === "completed") {
            const toolReplayMode =
              summarizedToolTurns.has(msg.info.id) && !pinnedToolCalls.has(part.callID) ? replayToolOutputs : "full"
            const outputText = part.state.time.compacted
              ? "[Old tool result content cleared]"
              : truncateToolOutput(part.state.output, options?.toolOutputMaxChars)
            const rawAttachments = (part.state.time.compacted || options?.stripMedia ? [] : (part.state.attachments ?? []))
              .filter((attachment) => attachment.mime !== "application/pdf" || supportsPdfInput(model))
            const attachments = yield* Effect.forEach(rawAttachments, (attachment) =>
              ArtifactStore.isReference(attachment.url)
                ? Effect.promise(() => ArtifactStore.toDataUrl(attachment.url)).pipe(Effect.map((url) => ({ ...attachment, url })))
                : Effect.succeed(attachment),
            )
            const newestTodo = latestTodo.get(msg.info.sessionID)
            const order = todoSnapshotOrder(part.state.metadata)
            const newestOrder = newestTodo?.state.status === "completed" ? todoSnapshotOrder(newestTodo.state.metadata) : undefined
            const comparableTodo = (!order && !newestOrder) || (order && newestOrder && order.scope === newestOrder.scope && order.sequence < newestOrder.sequence)
            const supersededTodo = part.tool === "todowrite" && newestTodo !== undefined && newestTodo !== part &&
              comparableTodo && summarizedToolTurns.has(msg.info.id) && todoSnapshot(part) !== undefined
            const snapshot = replayToolOutputs === "summary" ? todoSnapshot(part) : undefined
            const replayedOutputText = supersededTodo
              ? "[Historical TODO update superseded by the later complete TODO state]"
              : snapshot !== undefined
                ? `${outputText}\n${snapshot}`
                : summarizeToolOutput(part, outputText, attachments, toolReplayMode)

            // For providers that don't support media in tool results, extract media files
            // (images, PDFs) to be sent as a separate user message
            const replayAttachments = toolReplayMode === "full" ? attachments : []
            const mediaAttachments = replayAttachments.filter((a) => isMedia(a.mime))
            const extractedMedia = mediaAttachments.filter((a) => !supportsMediaInToolResult(a))
            if (extractedMedia.length > 0) {
              media.push(...extractedMedia)
            }
            const finalAttachments = replayAttachments.filter((a) => !isMedia(a.mime) || supportsMediaInToolResult(a))

            const output =
              finalAttachments.length > 0
                ? {
                    text: replayedOutputText,
                    attachments: finalAttachments,
                  }
                : replayedOutputText

            assistantMessage.parts.push({
              type: ("tool-" + part.tool) as `tool-${string}`,
              state: "output-available",
              toolCallId: part.callID,
              input: supersededTodo && replayToolInputs !== "full"
                ? { historical: "superseded TODO update; see the later complete TODO state" }
                : summarizeToolInput(part.state.input, toolInputReplayMode, part.tool),
              output,
              ...(part.metadata?.providerExecuted ? { providerExecuted: true } : {}),
              ...(differentModel ? {} : { callProviderMetadata: providerMeta(part.metadata) }),
            })
          }
          if (part.state.status === "error") {
            const output = part.state.metadata?.interrupted === true ? part.state.metadata.output : undefined
            if (typeof output === "string") {
              assistantMessage.parts.push({
                type: ("tool-" + part.tool) as `tool-${string}`,
                state: "output-available",
                toolCallId: part.callID,
                input: summarizeToolInput(part.state.input, toolInputReplayMode, part.tool),
                output,
                ...(part.metadata?.providerExecuted ? { providerExecuted: true } : {}),
                ...(differentModel ? {} : { callProviderMetadata: providerMeta(part.metadata) }),
              })
            } else {
              assistantMessage.parts.push({
                type: ("tool-" + part.tool) as `tool-${string}`,
                state: "output-error",
                toolCallId: part.callID,
                input: summarizeToolInput(part.state.input, toolInputReplayMode, part.tool),
                errorText: part.state.error,
                ...(part.metadata?.providerExecuted ? { providerExecuted: true } : {}),
                ...(differentModel ? {} : { callProviderMetadata: providerMeta(part.metadata) }),
              })
            }
          }
          // Handle pending/running tool calls to prevent dangling tool_use blocks
          // Anthropic/Claude APIs require every tool_use to have a corresponding tool_result
          if (part.state.status === "pending" || part.state.status === "running")
            assistantMessage.parts.push({
              type: ("tool-" + part.tool) as `tool-${string}`,
              state: "output-error",
              toolCallId: part.callID,
              input: summarizeToolInput(part.state.input, toolInputReplayMode, part.tool),
              errorText: "[Tool execution was interrupted]",
              ...(part.metadata?.providerExecuted ? { providerExecuted: true } : {}),
              ...(differentModel ? {} : { callProviderMetadata: providerMeta(part.metadata) }),
            })
        }
        if (part.type === "reasoning") {
          if (replayReasoning === "off") continue
          // A stream that emits an extra reasoning-start can persist a
          // zero-length reasoning part (observed: 2 reasoning-start events for a
          // single reasoning-end). Replayed, it becomes an empty reasoning
          // block, and a provider that round-trips the field (DeepSeek thinking
          // mode with tools) then answers 400 because a prior assistant turn
          // carries no `reasoning_content`. Drop it unless it holds provider
          // metadata (Anthropic signature, OpenAI encrypted id) that must be
          // replayed even when empty.
          if (part.text.length === 0 && (part.metadata == null || Object.keys(part.metadata).length === 0)) continue
          const text =
            reasoningMaxChars > 0 && !fullReasoningIDs.has(msg.info.id)
              ? truncateReasoning(part.text, reasoningMaxChars)
              : part.text
          if (differentModel) {
            if (text.trim().length > 0)
              assistantMessage.parts.push({
                type: "text",
                text,
              })
            continue
          }
          assistantMessage.parts.push({
            type: "reasoning",
            text,
            providerMetadata: part.metadata,
          })
        }
      }
      if (assistantMessage.parts.length > 0) {
        result.push(assistantMessage)
        // Inject pending media as a user message for providers that don't support
        // media (images, PDFs) in tool results
        if (media.length > 0) {
          result.push({
            id: MessageID.ascending(),
            role: "user",
            parts: [
              {
                type: "text" as const,
                text: SYNTHETIC_ATTACHMENT_PROMPT,
              },
              ...media.map((attachment) => ({
                type: "file" as const,
                url: attachment.url,
                mediaType: attachment.mime,
                filename: attachment.filename,
              })),
            ],
          })
        }
      }
    }
  }

  const tools = Object.fromEntries(Array.from(toolNames).map((toolName) => [toolName, { toModelOutput }]))

  return yield* Effect.promise(() =>
    convertToModelMessages(
      result.filter((msg) => msg.parts.some((part) => part.type !== "step-start")),
      {
        //@ts-expect-error (convertToModelMessages expects a ToolSet but only actually needs tools[name]?.toModelOutput)
        tools,
      },
    ),
  )
})

export function toModelMessages(
  input: WithParts[],
  model: Provider.Model,
  options?: {
    stripMedia?: boolean
    toolOutputMaxChars?: number
    replayToolInputs?: ReplayToolInputsMode
    replayToolOutputs?: ReplayToolOutputsMode
    replayReasoning?: ReplayReasoningMode
    reasoningMaxChars?: number
    reasoningKeepRecent?: number
    summaryBoundaryStep?: number
  },
): Promise<ModelMessage[]> {
  return Effect.runPromise(toModelMessagesEffect(input, model, options).pipe(Effect.provide(EffectLogger.layer)))
}

export const page = Effect.fn("MessageV2.page")(function* (input: {
  sessionID: SessionID
  limit: number
  before?: string
}) {
  const before = input.before ? cursor.decode(input.before) : undefined
  const where = before
    ? and(eq(MessageTable.session_id, input.sessionID), older(before))
    : eq(MessageTable.session_id, input.sessionID)
  const rows = Database.use((db) =>
    db
      .select()
      .from(MessageTable)
      .where(where)
      .orderBy(desc(MessageTable.time_created), desc(MessageTable.id))
      .limit(input.limit + 1)
      .all(),
  )
  if (rows.length === 0) {
    const row = Database.use((db) =>
      db.select({ id: SessionTable.id }).from(SessionTable).where(eq(SessionTable.id, input.sessionID)).get(),
    )
    if (!row) return yield* new NotFoundError({ message: `Session not found: ${input.sessionID}` })
    return {
      items: [] as WithParts[],
      more: false,
    }
  }

  const more = rows.length > input.limit
  const slice = more ? rows.slice(0, input.limit) : rows
  const items = hydrate(slice)
  items.reverse()
  const tail = slice.at(-1)
  return {
    items,
    more,
    cursor: more && tail ? cursor.encode({ id: tail.id, time: tail.time_created }) : undefined,
  }
})

export function* stream(sessionID: SessionID) {
  const size = 50
  let before: string | undefined
  while (true) {
    const next = Effect.runSync(
      page({ sessionID, limit: size, before }).pipe(
        Effect.catchIf(NotFoundError.isInstance, () =>
          Effect.succeed({ items: [] as WithParts[], more: false, cursor: undefined }),
        ),
      ),
    )
    if (next.items.length === 0) break
    for (let i = next.items.length - 1; i >= 0; i--) {
      yield next.items[i]
    }
    if (!next.more || !next.cursor) break
    before = next.cursor
  }
}

// The ascending id space is (timestamp * 0x1000 + counter) truncated to 48 bits,
// so it wraps about every 795 days — it last wrapped on 2026-08-14T11:19:55Z. An
// id minted after a wrap sorts before every id written before it, so the message
// disappears from every "newest by id" lookup (filterCompacted, latest, queued
// prompts): the run then exits on the previous, already closed turn and does
// nothing at all. Mint past the session's high water mark so a message written
// now always sorts last within its own session.
export function nextID(sessionID: SessionID, given?: MessageID) {
  const highest = Database.use((db) =>
    db
      .select({ id: MessageTable.id })
      .from(MessageTable)
      .where(eq(MessageTable.session_id, sessionID))
      .orderBy(desc(MessageTable.id))
      .limit(1)
      .get(),
  )
  return MessageID.ascending(Identifier.monotonic(given ?? MessageID.ascending(), highest?.id))
}

export function parts(message_id: MessageID) {
  const rows = Database.use((db) =>
    db.select().from(PartTable).where(eq(PartTable.message_id, message_id)).orderBy(PartTable.id).all(),
  )
  return rows.map(
    (row) =>
      ({
        ...row.data,
        id: row.id,
        sessionID: row.session_id,
        messageID: row.message_id,
      }) as Part,
  )
}

export const get = Effect.fn("MessageV2.get")(function* (input: { sessionID: SessionID; messageID: MessageID }) {
  const row = Database.use((db) =>
    db
      .select()
      .from(MessageTable)
      .where(and(eq(MessageTable.id, input.messageID), eq(MessageTable.session_id, input.sessionID)))
      .get(),
  )
  if (!row) return yield* new NotFoundError({ message: `Message not found: ${input.messageID}` })
  return {
    info: info(row),
    parts: parts(input.messageID),
  }
})

export function filterCompacted(msgs: Iterable<WithParts>) {
  const result = [] as WithParts[]
  const completed = new Set<string>()
  let retain: MessageID | undefined
  for (const msg of msgs) {
    result.push(msg)
    if (retain) {
      if (msg.info.id === retain) break
      continue
    }
    if (msg.info.role === "user" && completed.has(msg.info.id)) {
      const part = msg.parts.find((item): item is CompactionPart => item.type === "compaction")
      if (!part) continue
      if (!part.tail_start_id) break
      retain = part.tail_start_id
      if (msg.info.id === retain) break
      continue
    }
    if (msg.info.role === "user" && completed.has(msg.info.id) && msg.parts.some((part) => part.type === "compaction"))
      break
    if (msg.info.role === "assistant" && msg.info.summary && msg.info.finish && !msg.info.error)
      completed.add(msg.info.parentID)
  }
  result.reverse()
  const compactionIndex = result.findLastIndex(
    (msg) =>
      msg.info.role === "user" &&
      msg.parts.some((item): item is CompactionPart => item.type === "compaction" && item.tail_start_id !== undefined),
  )
  const compaction = result[compactionIndex]
  const part = compaction?.parts.find(
    (item): item is CompactionPart => item.type === "compaction" && item.tail_start_id !== undefined,
  )
  const summaryIndex = compaction
    ? result.findIndex(
        (msg, index) =>
          index > compactionIndex &&
          msg.info.role === "assistant" &&
          msg.info.summary &&
          msg.info.parentID === compaction.info.id,
      )
    : -1
  const tailIndex = part?.tail_start_id ? result.findIndex((msg) => msg.info.id === part.tail_start_id) : -1
  if (tailIndex >= 0 && tailIndex < compactionIndex && summaryIndex > compactionIndex) {
    return [
      ...result.slice(compactionIndex, summaryIndex + 1),
      ...result.slice(tailIndex, compactionIndex),
      ...result.slice(summaryIndex + 1),
    ]
  }
  return result
}

export const filterCompactedEffect = Effect.fnUntraced(function* (sessionID: SessionID) {
  return filterCompacted(stream(sessionID))
})

// filterCompacted reorders messages for model consumption
// ([compaction-user, summary, ...retained tail..., continue-user]), so array
// position is not chronological. Derive each binding by max id (MessageID
// is monotonic via MessageID.ascending) so a pre-compaction overflowing tail
// assistant doesn't get mistaken for the most recent turn. tasks are
// compaction/subtask parts attached to user messages newer than the latest
// finished assistant — i.e. unprocessed work.
export function latest(msgs: WithParts[]) {
  let user: User | undefined
  let assistant: Assistant | undefined
  let finished: Assistant | undefined
  for (const msg of msgs) {
    const info = msg.info
    if (info.role === "user" && (!user || info.id > user.id)) user = info
    if (info.role === "assistant" && (!assistant || info.id > assistant.id)) assistant = info
    if (info.role === "assistant" && info.finish && (!finished || info.id > finished.id)) finished = info
  }
  const tasks = msgs.flatMap((m) =>
    finished && m.info.id <= finished.id
      ? []
      : m.parts.filter((p): p is CompactionPart | SubtaskPart => p.type === "compaction" || p.type === "subtask"),
  )
  return { user, assistant, finished, tasks }
}

/** HTTP status carried by an error shape we did not construct, if any. */
function errorStatus(e: unknown): number | undefined {
  if (!isRecord(e)) return undefined
  for (const key of ["statusCode", "status", "code"] as const) {
    const value = e[key]
    if (typeof value === "number" && Number.isInteger(value) && value >= 100 && value < 600) return value
  }
  const response = e.response
  if (isRecord(response)) {
    const status = response.status
    if (typeof status === "number" && Number.isInteger(status) && status >= 100 && status < 600) return status
  }
  const data = e.data
  if (isRecord(data)) return errorStatus(data)
  return undefined
}

/** Transport trace kept on the persisted error for diagnostics. */
function transientMetadata(e: unknown) {
  const code = transientCode(e)
  return code ? { code } : undefined
}

/**
 * Last resort for an error shape no branch above recognized. A transport incident — transient
 * status, dropped socket, failed DNS — becomes a retryable `APIError`; anything else stays an
 * `UnknownError`. Provider SDKs often mark those failures non-retryable, which used to surface
 * one dropped socket as a fatal session error.
 */
function unclassified(e: unknown, ctx: { providerID: ProviderID }) {
  const status = errorStatus(e)
  if (!isTransientError(e) && !isTransientStatus(status)) {
    return new NamedError.Unknown({ message: errorMessage(e) }, { cause: e }).toObject()
  }
  return new APIError(
    {
      message: errorMessage(e),
      statusCode: status,
      isRetryable: true,
      metadata: transientMetadata(e),
    },
    { cause: e },
  ).toObject()
}

export function fromError(
  e: unknown,
  ctx: { providerID: ProviderID; aborted?: boolean; cause?: string },
): NonNullable<Assistant["error"]> {
  switch (true) {
    case e instanceof DOMException && e.name === "AbortError":
      return new AbortedError(
        // La cause nomme l'arrêt (« stoppé par l'opérateur », « annulé par le parent ») ; à défaut,
        // le message brut du DOMException reste la seule information disponible.
        { message: ctx.cause ?? e.message },
        {
          cause: e,
        },
      ).toObject()
    case OutputLengthError.isInstance(e):
      return e
    case LoadAPIKeyError.isInstance(e):
      return new AuthError(
        {
          providerID: ctx.providerID,
          message: e.message,
        },
        { cause: e },
      ).toObject()
    case (e as SystemError)?.code === "ECONNRESET":
      return new APIError(
        {
          message: "Connection reset by server",
          isRetryable: true,
          metadata: {
            code: (e as SystemError).code ?? "",
            syscall: (e as SystemError).syscall ?? "",
            message: (e as SystemError).message ?? "",
          },
        },
        { cause: e },
      ).toObject()
    case e instanceof Error && (e as FetchDecompressionError).code === "ZlibError":
      if (ctx.aborted) {
        return new AbortedError({ message: e.message }, { cause: e }).toObject()
      }
      return new APIError(
        {
          message: "Response decompression failed",
          isRetryable: true,
          metadata: {
            code: (e as FetchDecompressionError).code,
            message: e.message,
          },
        },
        { cause: e },
      ).toObject()
    case APICallError.isInstance(e):
      const parsed = ProviderError.parseAPICallError({
        providerID: ctx.providerID,
        error: e,
      })
      if (parsed.type === "context_overflow") {
        return new ContextOverflowError(
          {
            message: parsed.message,
            responseBody: parsed.responseBody,
          },
          { cause: e },
        ).toObject()
      }

      return new APIError(
        {
          message: parsed.message,
          statusCode: parsed.statusCode,
          // Un incident de transport se lit aussi hors du drapeau du SDK : statut transitoire
          // (5xx, 408, 425, 429) ou texte/cause de coupure. Certains backends provider le
          // marquent `isRetryable: false` par défaut.
          isRetryable: parsed.isRetryable || isTransientStatus(parsed.statusCode) || isTransientError(e),
          responseHeaders: parsed.responseHeaders,
          responseBody: parsed.responseBody,
          metadata: parsed.metadata,
        },
        { cause: e },
      ).toObject()
    // Filet pour les backends provider dont l'erreur n'est pas un `APICallError` : `LLMError` du
    // runtime natif, erreur du SDK propriétaire (Anthropic, OpenAI, …). Sans ce filet elles
    // tombaient en `UnknownError` non réessayable et coupaient la session sur une coupure de
    // socket que le provider n'avait pas marquée.
    case e instanceof Error:
      return unclassified(e, ctx)
    default:
      try {
        const parsed = ProviderError.parseStreamError(e)
        if (parsed) {
          if (parsed.type === "context_overflow") {
            return new ContextOverflowError(
              {
                message: parsed.message,
                responseBody: parsed.responseBody,
              },
              { cause: e },
            ).toObject()
          }
          return new APIError(
            {
              message: parsed.message,
              isRetryable: parsed.isRetryable,
              responseBody: parsed.responseBody,
            },
            {
              cause: e,
            },
          ).toObject()
        }
      } catch {}
      // Une forme non reconnue peut encore porter une coupure de transport : on la classe
      // avant de la rendre non réessayable.
      const status = errorStatus(e)
      if (isTransientError(e) || isTransientStatus(status)) return unclassified(e, ctx)
      return new NamedError.Unknown({ message: JSON.stringify(e) }, { cause: e }).toObject()
  }
}

export * as MessageV2 from "./message-v2"
