import { Config, ConfigProvider, Context, Effect, Layer, Option } from "effect"
import { ConfigService } from "@/effect/config-service"

const bool = (name: string) => Config.boolean(name).pipe(Config.withDefault(false))
const positiveInteger = (name: string) =>
  Config.number(name).pipe(
    Config.map((value) => (Number.isInteger(value) && value > 0 ? value : undefined)),
    Config.orElse(() => Config.succeed(undefined)),
  )
const optionalString = (name: string) =>
  Config.string(name).pipe(
    Config.option,
    Config.map((value) => Option.getOrElse(value, () => undefined)),
  )
const experimental = bool("OPENCODE_EXPERIMENTAL")
const enabledByExperimental = (name: string) =>
  Config.all({ experimental, enabled: Config.boolean(name).pipe(Config.option) }).pipe(
    Config.map((flags) => Option.getOrElse(flags.enabled, () => flags.experimental)),
  )

export class Service extends ConfigService.Service<Service>()("@opencode/RuntimeFlags", {
  autoShare: bool("OPENCODE_AUTO_SHARE"),
  pure: bool("OPENCODE_PURE"),
  disableDefaultPlugins: bool("OPENCODE_DISABLE_DEFAULT_PLUGINS"),
  disableChannelDb: bool("OPENCODE_DISABLE_CHANNEL_DB"),
  disableEmbeddedWebUi: bool("OPENCODE_DISABLE_EMBEDDED_WEB_UI"),
  // Serve a locally built web UI (e.g. packages/webui/dist) instead of the embedded bundle or the
  // upstream proxy. This is what makes a single command enough to run the web version.
  webUiDir: optionalString("OPENCODE_WEB_UI_DIR"),
  disableExternalSkills: bool("OPENCODE_DISABLE_EXTERNAL_SKILLS"),
  disableLspDownload: bool("OPENCODE_DISABLE_LSP_DOWNLOAD"),
  skipMigrations: bool("OPENCODE_SKIP_MIGRATIONS"),
  disableClaudeCodePrompt: Config.all({
    broad: bool("OPENCODE_DISABLE_CLAUDE_CODE"),
    direct: bool("OPENCODE_DISABLE_CLAUDE_CODE_PROMPT"),
  }).pipe(Config.map((flags) => flags.broad || flags.direct)),
  disableClaudeCodeSkills: Config.all({
    broad: bool("OPENCODE_DISABLE_CLAUDE_CODE"),
    direct: bool("OPENCODE_DISABLE_CLAUDE_CODE_SKILLS"),
  }).pipe(Config.map((flags) => flags.broad || flags.direct)),
  enableExa: Config.all({
    experimental,
    enabled: bool("OPENCODE_ENABLE_EXA"),
    legacy: bool("OPENCODE_EXPERIMENTAL_EXA"),
  }).pipe(Config.map((flags) => flags.experimental || flags.enabled || flags.legacy)),
  enableParallel: Config.all({
    enabled: bool("OPENCODE_ENABLE_PARALLEL"),
    legacy: bool("OPENCODE_EXPERIMENTAL_PARALLEL"),
  }).pipe(Config.map((flags) => flags.enabled || flags.legacy)),
  enableExperimentalModels: bool("OPENCODE_ENABLE_EXPERIMENTAL_MODELS"),
  enableQuestionTool: bool("OPENCODE_ENABLE_QUESTION_TOOL"),
  experimentalScout: enabledByExperimental("OPENCODE_EXPERIMENTAL_SCOUT"),
  experimentalBackgroundSubagents: enabledByExperimental("OPENCODE_EXPERIMENTAL_BACKGROUND_SUBAGENTS"),
  experimentalLspTy: bool("OPENCODE_EXPERIMENTAL_LSP_TY"),
  experimentalLspTool: enabledByExperimental("OPENCODE_EXPERIMENTAL_LSP_TOOL"),
  experimentalOxfmt: enabledByExperimental("OPENCODE_EXPERIMENTAL_OXFMT"),
  experimentalPlanMode: enabledByExperimental("OPENCODE_EXPERIMENTAL_PLAN_MODE"),
  experimentalDagOrchestration: enabledByExperimental("OPENCODE_EXPERIMENTAL_DAG_ORCHESTRATION"),
  experimentalInspectBatch: bool("OPENCODE_EXPERIMENTAL_INSPECT_BATCH"),
  // NORME-01: dedicated opt-in flag for the code mode (run_code), not an
  // OPENCODE_EXPERIMENTAL_* alias.
  codeMode: bool("OPENCODE_CODE_MODE"),
  experimentalLeanProtocolDedupe: bool("OPENCODE_EXPERIMENTAL_LEAN_PROTOCOL_DEDUPE"),
  experimentalBoundedSubagentResults: bool("OPENCODE_EXPERIMENTAL_BOUNDED_SUBAGENT_RESULTS"),
  experimentalPhaseCapsuleShadow: bool("OPENCODE_EXPERIMENTAL_PHASE_CAPSULE_SHADOW"),
  experimentalQaProofAdvisory: bool("OPENCODE_EXPERIMENTAL_QA_PROOF_ADVISORY"),
  experimentalRiskPlannerAdvisory: bool("OPENCODE_EXPERIMENTAL_RISK_PLANNER_ADVISORY"),
  experimentalDagReadOnly: bool("OPENCODE_EXPERIMENTAL_DAG_READ_ONLY"),
  // Pipeline de sous-agents : plusieurs `task` chaînés dans un seul appel, avec barrières. Un `bool`
  // et non `enabledByExperimental` : OPENCODE_EXPERIMENTAL=true ne doit pas changer la façon dont un
  // tour planifie des sous-agents.
  experimentalTaskPipeline: bool("OPENCODE_EXPERIMENTAL_TASK_PIPELINE"),
  experimentalLeanOutputBudget: bool("OPENCODE_EXPERIMENTAL_LEAN_OUTPUT_BUDGET"),
  experimentalTurnPlan: bool("OPENCODE_EXPERIMENTAL_TURN_PLAN"),
  experimentalSkillSlots: bool("OPENCODE_EXPERIMENTAL_SKILL_SLOTS"),
  experimentalSwarm: enabledByExperimental("OPENCODE_EXPERIMENTAL_SWARM"),
  // Messagerie entre agents (norme ACM/1, `docs/agent-messaging.md`). `bool` et non
  // `enabledByExperimental` : activer le mode expérimental global ne doit pas, à lui seul,
  // ouvrir un canal par lequel un agent peut réveiller un autre agent.
  experimentalAgentMessaging: bool("OPENCODE_EXPERIMENTAL_AGENT_MESSAGING"),
  experimentalEventSystem: enabledByExperimental("OPENCODE_EXPERIMENTAL_EVENT_SYSTEM"),
  experimentalWorkspaces: enabledByExperimental("OPENCODE_EXPERIMENTAL_WORKSPACES"),
  experimentalIconDiscovery: enabledByExperimental("OPENCODE_EXPERIMENTAL_ICON_DISCOVERY"),
  acpNext: bool("OPENCODE_ACP_NEXT"),
  outputTokenMax: positiveInteger("OPENCODE_EXPERIMENTAL_OUTPUT_TOKEN_MAX"),
  bashDefaultTimeoutMs: positiveInteger("OPENCODE_EXPERIMENTAL_BASH_DEFAULT_TIMEOUT_MS"),
  streamTimeoutMs: positiveInteger("OPENCODE_EXPERIMENTAL_STREAM_TIMEOUT_MS"),
  // H8: the stream idle watchdog is OFF by default — opt in with
  // OPENCODE_EXPERIMENTAL_STREAM_TIMEOUT_MS. Armed by default it killed healthy
  // turns that were waiting on the operator (a `question` tool call is itself a
  // stream event, so the answer time counts as an inter-chunk gap).
  // OPENCODE_DISABLE_STREAM_TIMEOUT stays the absolute kill switch.
  disableStreamTimeout: bool("OPENCODE_DISABLE_STREAM_TIMEOUT"),
  experimentalNativeLlm: bool("OPENCODE_EXPERIMENTAL_NATIVE_LLM"),
  // Opt-in : le préchauffage des clients MCP est payé PAR INSTANCE. Le TUI hydrate chaque dossier
  // ajouté en créant son instance, donc N dossiers = N × tous les serveurs MCP. Mesuré le
  // 2026-10-23 : 6 instances → 36 clients MCP et 12 sockets, processus à 95 % de CPU. Les clients
  // se matérialisent de toute façon au premier usage : la chauffe est donc désactivée par défaut.
  mcpWarmup: bool("OPENCODE_EXPERIMENTAL_MCP_WARMUP"),
  client: Config.string("OPENCODE_CLIENT").pipe(Config.withDefault("cli")),
}) {}

export type Info = Context.Service.Shape<typeof Service>

const emptyConfigLayer = Service.defaultLayer.pipe(
  Layer.provide(ConfigProvider.layer(ConfigProvider.fromUnknown({}))),
  Layer.orDie,
)

export const layer = (overrides: Partial<Info> = {}) =>
  Layer.effect(
    Service,
    Effect.gen(function* () {
      const flags = yield* Service
      return Service.of({ ...flags, ...overrides })
    }),
  ).pipe(Layer.provide(emptyConfigLayer))

export const defaultLayer = Service.defaultLayer.pipe(Layer.orDie)

export * as RuntimeFlags from "./runtime-flags"
