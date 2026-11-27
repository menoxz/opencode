import { type SecurityMode, SECURITY_GATED_TOOLS } from "./security"
import { SubagentListTool } from "./subagent"
import { SessionContextTool, SessionInfoTool } from "./session-info"
import { EnvironmentTool } from "./environment"
import { TurnPlanTool } from "./turn-plan"
import { PlanExitTool } from "./plan"
import { PlanningTool } from "./planning"
import { TasksTool, loadTasks, renderTaskCatalog } from "./tasks"
import { WorkspaceHandoffTool } from "./workspace-handoff"
import {
  ApplyContractFromPromptTool,
  CompleteObjectifTool,
  CompleteObjectiveTool,
  CreateObjectifTool,
  CreateObjectiveTool,
  EditObjectifTool,
  EditObjectiveTool,
  SuggestObjectifTool,
} from "./goal-contract"
import { Session } from "@/session/session"
import { CompactTool } from "./compact"
import { QuestionTool } from "./question"
import { JevTool } from "./jev"
import { ShellTool } from "./shell"
import { EditTool } from "./edit"
import { GlobTool } from "./glob"
import { GrepTool } from "./grep"
import { ReadTool } from "./read"
import { InspectBatchTool } from "./inspect-batch"
import { RunCodeTool } from "./run-code"
import { codeModeEnabled } from "./run-code-config"
import { selectVisibleGoalContractTools } from "./protocol-dedupe"
import { TaskTool } from "./task"
import { MessageReadTool, MessageTool } from "./message"
import * as SessionStatus from "@/session/status"
import { TodoWriteTool } from "./todo"
import { WebFetchTool } from "./webfetch"
import { WriteTool } from "./write"
import { InvalidTool } from "./invalid"
import { SkillTool } from "./skill"
import { SkillSearchTool } from "./skill_search"
import {
  McpListTool,
  McpConnectTool,
  McpDisconnectTool,
  McpReloadTool,
} from "./mcp"
import * as Tool from "./tool"
import { Config } from "@/config/config"
import * as TurnPlan from "@/session/turn-plan"
import { type ToolContext as PluginToolContext, type ToolDefinition } from "@opencode-ai/plugin"
import type { JSONSchema7, JSONSchema7Definition } from "@ai-sdk/provider"
import { Schema } from "effect"
import z from "zod"
import { Plugin } from "../plugin"
import { Provider } from "@/provider/provider"
import { ProviderID, type ModelID } from "../provider/schema"
import { WebSearchTool } from "./websearch"
import { RepoCloneTool } from "./repo_clone"
import { RepoOverviewTool } from "./repo_overview"
import { RepositoryCache } from "@/reference/repository-cache"
import * as Log from "@opencode-ai/core/util/log"
import { LspTool } from "./lsp"
import * as Truncate from "./truncate"
import { ApplyPatchTool } from "./apply_patch"
import { Glob } from "@opencode-ai/core/util/glob"
import path from "path"
import fs from "fs/promises"
import { existsSync } from "fs"
import { pathToFileURL } from "url"
import { Effect, Layer, Context } from "effect"
import { FetchHttpClient, HttpClient } from "effect/unstable/http"
import { ChildProcessSpawner } from "effect/unstable/process/ChildProcessSpawner"
import { CrossSpawnSpawner } from "@opencode-ai/core/cross-spawn-spawner"
import { Ripgrep } from "../file/ripgrep"
import { Format } from "../format"
import { InstanceState } from "@/effect/instance-state"
import { EffectBridge } from "@/effect/bridge"
import { Question } from "../question"
import { Todo } from "../session/todo"
import { LSP } from "@/lsp/lsp"
import { Instruction } from "../session/instruction"
import { AppFileSystem } from "@opencode-ai/core/filesystem"
import { Bus } from "../bus"
import { MCP } from "../mcp"
import { Agent } from "../agent/agent"
import { Git } from "@/git"
import { Skill } from "../skill"
import { Permission } from "@/permission"
import { Reference } from "@/reference/reference"
import { BackgroundJob } from "@/background/job"
import { RuntimeFlags } from "@/effect/runtime-flags"
import { Service as ToolCacheService } from "./cache"
import { Service as SearchIndexService } from "./search-index"

const log = Log.create({ service: "tool.registry" })

export function webSearchEnabled(providerID: ProviderID, flags = { exa: false, parallel: false }) {
  return providerID === ProviderID.opencode || flags.exa || flags.parallel
}

type TaskDef = Tool.InferDef<typeof TaskTool>
type ReadDef = Tool.InferDef<typeof ReadTool>

type State = {
  version: number
  // Plugin generation this catalogue was built from. Plugin-provided tools are part of the
  // catalogue, so a plugin reload must make it stale.
  pluginGeneration: number
  custom: Tool.Def[]
  builtin: Tool.Def[]
  task: TaskDef
  read: ReadDef
}

export interface Interface {
  readonly catalogVersion: () => Effect.Effect<number>
  // Drops the memoised catalogue so the next access rebuilds it. Plugin-provided tools are part of
  // this state, so a plugin reload must invalidate it, otherwise a tool added or removed by a plugin
  // stays invisible until the process restarts.
  readonly invalidate: () => Effect.Effect<void>
  readonly ids: () => Effect.Effect<string[]>
  readonly all: () => Effect.Effect<Tool.Def[]>
  readonly named: () => Effect.Effect<{ task: TaskDef; read: ReadDef }>
  readonly tools: (model: {
    providerID: ProviderID
    modelID: ModelID
    agent: Agent.Info
    forceWriteTools?: boolean
    securityMode?: SecurityMode
  }) => Effect.Effect<Tool.Def[]>
}

let catalogSequence = 0

export class Service extends Context.Service<Service, Interface>()("@opencode/ToolRegistry") {}

export const layer: Layer.Layer<
  Service,
  never,
  | Config.Service
  | Plugin.Service
  | Question.Service
  | Todo.Service
  | Agent.Service
  | Skill.Service
  | Session.Service
  | SessionStatus.Service
  | BackgroundJob.Service
  | Provider.Service
  | Git.Service
  | RepositoryCache.Service
  | Reference.Service
  | LSP.Service
  | Instruction.Service
  | AppFileSystem.Service
  | Bus.Service
  | HttpClient.HttpClient
  | ChildProcessSpawner
  | Ripgrep.Service
  | Format.Service
  | Truncate.Service
  | RuntimeFlags.Service
  | ToolCacheService
  | SearchIndexService
  | MCP.Service
> = Layer.effect(
  Service,
  Effect.gen(function* () {
    const config = yield* Config.Service
    const afs = yield* AppFileSystem.Service
    const plugin = yield* Plugin.Service
    const agents = yield* Agent.Service
    const skill = yield* Skill.Service
    const truncate = yield* Truncate.Service
    const flags = yield* RuntimeFlags.Service

    const invalid = yield* InvalidTool
    const task = yield* TaskTool
    const message = yield* MessageTool
    const messageRead = yield* MessageReadTool
    const read = yield* ReadTool
    const inspectBatch = yield* InspectBatchTool
    const runCode = yield* RunCodeTool
    const question = yield* QuestionTool
    const jev = yield* JevTool
    const todo = yield* TodoWriteTool
    const lsptool = yield* LspTool
    const plan = yield* PlanExitTool
    const planning = yield* PlanningTool
    const tasks = yield* TasksTool
    const workspaceHandoff = yield* WorkspaceHandoffTool
    const webfetch = yield* WebFetchTool
    const websearch = yield* WebSearchTool
    const mcpList = yield* McpListTool
    const mcpConnect = yield* McpConnectTool
    const mcpDisconnect = yield* McpDisconnectTool
    const mcpReload = yield* McpReloadTool
    const repoClone = yield* RepoCloneTool
    const repoOverview = yield* RepoOverviewTool
    const shell = yield* ShellTool
    const globtool = yield* GlobTool
    const writetool = yield* WriteTool
    const edit = yield* EditTool
    const greptool = yield* GrepTool
    const patchtool = yield* ApplyPatchTool
    const skilltool = yield* SkillTool
    const skillsearch = yield* SkillSearchTool
    const subagentlist = yield* SubagentListTool
    const sessionContext = yield* SessionContextTool
    const sessionInfo = yield* SessionInfoTool
    const environment = yield* EnvironmentTool
    const turnPlan = yield* TurnPlanTool
    const createObjectif = yield* CreateObjectifTool
    const createObjective = yield* CreateObjectiveTool
    const editObjectif = yield* EditObjectifTool
    const editObjective = yield* EditObjectiveTool
    const suggestObjectif = yield* SuggestObjectifTool
    const completeObjectif = yield* CompleteObjectifTool
    const completeObjective = yield* CompleteObjectiveTool
    const applyContractFromPrompt = yield* ApplyContractFromPromptTool
    const compactTool = yield* CompactTool
    const agent = yield* Agent.Service

    const state = yield* InstanceState.make<State>(
      Effect.fn("ToolRegistry.state")(function* (ctx) {
        const custom: Tool.Def[] = []

        function fromPlugin(id: string, def: ToolDefinition): Tool.Def {
          // Plugin tools still expose Zod args publicly; keep that compatibility
          // boxed at the registry boundary and give the LLM the original JSON Schema.
          // Normalize missing args to `{}` once — pre-1.14.49 the code was
          // `z.object(def.args)` and Zod silently tolerated undefined (#27451, #27630).
          const args = def.args ?? {}
          const entries = Object.entries(args)
          const allZod = entries.every((entry) => isZodType(entry[1]))
          const zodParams = allZod ? z.object(args) : undefined
          const jsonSchema = zodParams ? zodJsonSchema(zodParams) : legacyJsonSchema(entries)
          const parameters = zodParams
            ? Schema.declare<unknown>((u): u is unknown => zodParams.safeParse(u).success)
            : Schema.Unknown
          return {
            id,
            parameters,
            jsonSchema,
            description: def.description,
            execute: (args, toolCtx) =>
              Effect.gen(function* () {
                // Bridge the host's Effect-based `ask` into a Promise-returning
                // function for the plugin to make sure context persists
                const bridge = yield* EffectBridge.make()
                const pluginCtx: PluginToolContext = {
                  ...toolCtx,
                  ask: (req) => bridge.promise(toolCtx.ask(req)),
                  directory: ctx.directory,
                  worktree: ctx.worktree,
                }
                const result = yield* Effect.promise(() => def.execute(args as any, pluginCtx))
                const output = typeof result === "string" ? result : result.output
                const metadata = typeof result === "string" ? {} : (result.metadata ?? {})
                const attachments = typeof result === "string" ? undefined : result.attachments
                const info = yield* agent.get(toolCtx.agent)
                const out = yield* truncate.output(output, {}, info)
                return {
                  title: typeof result === "string" ? "" : (result.title ?? ""),
                  output: out.truncated ? out.content : output,
                  attachments,
                  metadata: {
                    ...metadata,
                    truncated: out.truncated,
                    ...(out.truncated && { outputPath: out.outputPath }),
                  },
                }
              }).pipe(
                Effect.withSpan("Tool.execute", {
                  attributes: {
                    "tool.name": id,
                    "session.id": toolCtx.sessionID,
                    "message.id": toolCtx.messageID,
                    ...(toolCtx.callID ? { "tool.call_id": toolCtx.callID } : {}),
                  },
                }),
              ),
          }
        }

        const dirs = yield* config.directories()
        const scans = dirs.filter((dir) => existsSync(dir)).map((dir) => ({
          dir,
          matches: Glob.scanSync("{tool,tools}/*.{js,ts}", { cwd: dir, absolute: true, dot: true, symlink: false }),
        }))
        if (scans.some((scan) => scan.matches.length > 0)) yield* config.waitForDependencies()
        for (const scan of scans) {
          const rootPath = path.resolve(scan.dir)
          const realRootPath = yield* Effect.promise(() => fs.realpath(rootPath)).pipe(
            Effect.catch(() => Effect.succeed(rootPath)),
          )

          for (const match of scan.matches) {
            const resolvedMatch = path.resolve(match)
            if (!isPathWithinDirectory(resolvedMatch, rootPath)) {
              log.warn("ignoring custom tool outside configured directory", {
                root: rootPath,
                match,
                resolvedMatch,
              })
              continue
            }

            const realMatchPath = yield* Effect.promise(() => fs.realpath(resolvedMatch)).pipe(
              Effect.catch(() => Effect.succeed(resolvedMatch)),
            )
            if (!isPathWithinDirectory(realMatchPath, realRootPath)) {
              log.warn("ignoring custom tool resolved outside configured directory", {
                root: rootPath,
                realRootPath,
                match,
                resolvedMatch,
                realMatchPath,
              })
              continue
            }

            const namespace = path.basename(resolvedMatch, path.extname(resolvedMatch))
            // `resolvedMatch` is an absolute filesystem path from `Glob.scanSync(..., { absolute: true })`.
            // Import it as `file://` so Node on Windows accepts the dynamic import.
            const mod = yield* Effect.promise(() => import(pathToFileURL(resolvedMatch).href))
            for (const [id, def] of Object.entries(mod)) {
              if (!isPluginTool(def)) continue
              custom.push(fromPlugin(id === "default" ? namespace : `${namespace}_${id}`, def))
            }
          }
        }

        const plugins = yield* plugin.list()
        for (const p of plugins) {
          for (const [id, def] of Object.entries(p.tool ?? {})) {
            custom.push(fromPlugin(id, def))
          }
        }

        const cfg = yield* config.get()
        const planningEnabled = cfg.experimental?.planning?.enabled === true
        const questionEnabled = ["app", "cli", "desktop"].includes(flags.client) || flags.enableQuestionTool

        const tool = yield* Effect.all({
          invalid: Tool.init(invalid),
          shell: Tool.init(shell),
          read: Tool.init(read),
          inspect_batch: Tool.init(inspectBatch),
          glob: Tool.init(globtool),
          grep: Tool.init(greptool),
          edit: Tool.init(edit),
          write: Tool.init(writetool),
          task: Tool.init(task),
          tasks: Tool.init(tasks),
          message: Tool.init(message),
          message_read: Tool.init(messageRead),
          workspace_handoff: Tool.init(workspaceHandoff),
          fetch: Tool.init(webfetch),
          jev: Tool.init(jev),
          todo: Tool.init(todo),
          search: Tool.init(websearch),
          repo_clone: Tool.init(repoClone),
          repo_overview: Tool.init(repoOverview),
          skill: Tool.init(skilltool),
          skill_search: Tool.init(skillsearch),
          subagent: Tool.init(subagentlist),
          session_context: Tool.init(sessionContext),
          session_info: Tool.init(sessionInfo),
          environment: Tool.init(environment),
          turn_plan: Tool.init(turnPlan),
          create_objectif: Tool.init(createObjectif),
          create_objective: Tool.init(createObjective),
          edit_objectif: Tool.init(editObjectif),
          edit_objective: Tool.init(editObjective),
          suggest_objectif: Tool.init(suggestObjectif),
          complete_objectif: Tool.init(completeObjectif),
          complete_objective: Tool.init(completeObjective),
          apply_contract_from_prompt: Tool.init(applyContractFromPrompt),
          compact: Tool.init(compactTool),
          patch: Tool.init(patchtool),
          run_code: Tool.init(runCode),
          question: Tool.init(question),
          lsp: Tool.init(lsptool),
          plan: Tool.init(plan),
          planning: Tool.init(planning),
          mcp_list: Tool.init(mcpList),
          mcp_connect: Tool.init(mcpConnect),
          mcp_disconnect: Tool.init(mcpDisconnect),
          mcp_reload: Tool.init(mcpReload),
        })

        const pluginGeneration = yield* plugin.version()
        return {
          version: ++catalogSequence,
          pluginGeneration,
          custom,
          builtin: [
            tool.invalid,
            ...(questionEnabled ? [tool.question] : []),
            tool.shell,
            tool.read,
            ...(flags.experimentalInspectBatch || cfg.experimental?.batch_tool === true ? [tool.inspect_batch] : []),
            tool.glob,
            tool.grep,
            tool.edit,
            tool.write,
            tool.task,
            tool.tasks,
            ...(flags.experimentalAgentMessaging ? [tool.message, tool.message_read] : []),
            tool.workspace_handoff,
            tool.fetch,
            tool.jev,
            tool.todo,
            tool.search,
            tool.repo_overview,
            ...(flags.experimentalScout ? [tool.repo_clone] : []),
            tool.skill,
            tool.skill_search,
            tool.subagent,
            tool.session_context,
            tool.session_info,
            ...(cfg.experimental?.hot_path?.environment_state === true ? [tool.environment] : []),
            ...(TurnPlan.enabled({ flag: flags.experimentalTurnPlan, config: cfg.experimental?.turn_plan }) ? [tool.turn_plan] : []),
            ...(selectVisibleGoalContractTools(flags.experimentalLeanProtocolDedupe, {
              create_objectif: tool.create_objectif,
              create_objective: tool.create_objective,
              edit_objectif: tool.edit_objectif,
              edit_objective: tool.edit_objective,
              suggest_objectif: tool.suggest_objectif,
              complete_objectif: tool.complete_objectif,
              complete_objective: tool.complete_objective,
              apply_contract_from_prompt: tool.apply_contract_from_prompt,
            }) as Tool.Def[]),
            tool.compact,
            tool.patch,
            ...(codeModeEnabled({ flag: flags.codeMode, config: cfg.experimental?.code_mode }) ? [tool.run_code] : []),
            ...(flags.experimentalLspTool ? [tool.lsp] : []),
            ...(flags.experimentalPlanMode && flags.client === "cli" ? [tool.plan] : []),
            ...(planningEnabled ? [tool.planning] : []),
            tool.mcp_list,
            tool.mcp_connect,
            tool.mcp_disconnect,
            tool.mcp_reload,
          ],
          task: tool.task,
          read: tool.read,
        }
      }),
    )

    const all: Interface["all"] = Effect.fn("ToolRegistry.all")(function* () {
      // Plugin-provided tools are baked into this catalogue, and the plugin generation that produced
      // them is part of the catalogue's validity: after a plugin reload the catalogue is rebuilt
      // instead of serving tools from plugins that changed, were added or were removed.
      const current = yield* plugin.version()
      let s = yield* InstanceState.get(state)
      if (s.pluginGeneration !== current) {
        yield* InstanceState.invalidate(state)
        s = yield* InstanceState.get(state)
      }
      return [...s.builtin, ...s.custom] as Tool.Def[]
    })

    const catalogVersion: Interface["catalogVersion"] = Effect.fn("ToolRegistry.catalogVersion")(function* () {
      return (yield* InstanceState.get(state)).version
    })

    const invalidate: Interface["invalidate"] = Effect.fn("ToolRegistry.invalidate")(function* () {
      yield* InstanceState.invalidate(state)
    })

    const ids: Interface["ids"] = Effect.fn("ToolRegistry.ids")(function* () {
      return (yield* all()).map((tool) => tool.id)
    })

    const describeSkill = Effect.fn("ToolRegistry.describeSkill")(function* (agent: Agent.Info) {
      const count = (yield* skill.available(agent)).length
      if (count === 0) return "No skills are currently available."
      return [
        "Available skills are listed in your system prompt.",
        "Check that list to find a matching skill, then use this tool to load it.",
        `${count} skill(s) currently available.`,
      ].join("\n")
    })

    // Task-usage guidance lives with the tool that uses it, not in the session
    // system prompt: the model sees the concrete task names at call time, and
    // the guidance disappears with the tool instead of taxing every agent.
    const describeTasks = Effect.fn("ToolRegistry.describeTasks")(function* () {
      const directory = yield* InstanceState.directory
      const cfg = yield* config.get()
      const tasks = yield* loadTasks(directory, cfg, afs).pipe(Effect.catch(() => Effect.succeed({})))
      return renderTaskCatalog(tasks)
    })

    const describeTask = Effect.fn("ToolRegistry.describeTask")(function* (agent: Agent.Info) {
      const items = (yield* agents.list()).filter((item) => item.mode !== "primary")
      const filtered = items.filter(
        (item) => Permission.evaluate("task", item.name, agent.permission).action !== "deny",
      )
      const list = filtered.toSorted((a, b) => a.name.localeCompare(b.name))
      const description = list
        .map(
          (item) =>
            `- ${item.name}: ${item.description ?? "This subagent should only be called manually by the user."}`,
        )
        .join("\n")
      return ["Available agent types and the tools they have access to:", description].join("\n")
    })

    const tools: Interface["tools"] = Effect.fn("ToolRegistry.tools")(function* (input) {
      const mode = input.securityMode ?? "interactive-tui"
      const filtered = (yield* all()).filter((tool) => {
        // Security: gate write/bash in eval mode
        if (SECURITY_GATED_TOOLS.has(tool.id)) {
          if (mode === "eval") return false
          if (mode === "cli-batch" && !input.forceWriteTools) return false
        }

        if (tool.id === WebSearchTool.id) {
          return webSearchEnabled(input.providerID, { exa: flags.enableExa, parallel: flags.enableParallel })
        }

        const usePatch =
          input.modelID.includes("gpt-") && !input.modelID.includes("oss") && !input.modelID.includes("gpt-4")
        if (tool.id === ApplyPatchTool.id) return usePatch
        if (tool.id === EditTool.id || tool.id === WriteTool.id) return !usePatch

        return true
      })

      return yield* Effect.forEach(
        filtered,
        Effect.fnUntraced(function* (tool: Tool.Def) {
          using _ = log.time(tool.id)
          const output = {
            description: tool.description,
            parameters: tool.parameters,
            jsonSchema: tool.jsonSchema,
          }
          yield* plugin.trigger("tool.definition", { toolID: tool.id }, output)
          const jsonSchema =
            output.parameters === tool.parameters || output.jsonSchema !== tool.jsonSchema
              ? output.jsonSchema
              : undefined
          return {
            id: tool.id,
            description: [
              output.description,
              tool.id === TaskTool.id ? yield* describeTask(input.agent) : undefined,
              tool.id === SkillTool.id ? yield* describeSkill(input.agent) : undefined,
              tool.id === TasksTool.id ? yield* describeTasks() : undefined,
            ]
              .filter(Boolean)
              .join("\n"),
            parameters: output.parameters,
            jsonSchema,
            execute: tool.execute,
            formatValidationError: tool.formatValidationError,
          }
        }),
        { concurrency: "unbounded" },
      )
    })

    const named: Interface["named"] = Effect.fn("ToolRegistry.named")(function* () {
      const s = yield* InstanceState.get(state)
      return { task: s.task, read: s.read }
    })

    return Service.of({ catalogVersion, invalidate, ids, all, named, tools })
  }),
)

export const defaultLayer = Layer.suspend(() =>
  layer
    .pipe(
      Layer.provide(
        Layer.mergeAll(
          Config.defaultLayer,
          Plugin.defaultLayer,
          Question.defaultLayer,
          Todo.defaultLayer,
          Skill.defaultLayer,
          Agent.defaultLayer,
          Session.defaultLayer,
          SessionStatus.defaultLayer,
          BackgroundJob.defaultLayer,
          Provider.defaultLayer,
          Git.defaultLayer,
          RepositoryCache.defaultLayer,
          Reference.defaultLayer,
          LSP.defaultLayer,
          Instruction.defaultLayer,
          AppFileSystem.defaultLayer,
          Bus.layer,
          FetchHttpClient.layer,
          Format.defaultLayer,
          CrossSpawnSpawner.defaultLayer,
          Ripgrep.defaultLayer,
          Truncate.defaultLayer,
          RuntimeFlags.defaultLayer,
          ToolCacheService.defaultLayer,
          SearchIndexService.defaultLayer,
          MCP.defaultLayer,
        ),
      ),
    )
)

function isZodType(value: unknown): value is z.ZodType {
  return typeof value === "object" && value !== null && "_zod" in value
}

function isPluginTool(value: unknown): value is ToolDefinition {
  return typeof value === "object" && value !== null && "args" in value && "description" in value && "execute" in value
}

function isJsonSchemaDefinition(value: unknown): value is JSONSchema7Definition {
  return typeof value === "boolean" || (typeof value === "object" && value !== null && !Array.isArray(value))
}

function legacyJsonSchema(entries: [string, unknown][]): JSONSchema7 {
  const properties = Object.fromEntries(
    entries.filter((entry): entry is [string, JSONSchema7Definition] => isJsonSchemaDefinition(entry[1])),
  )
  return {
    type: "object",
    properties,
    required: Object.keys(properties),
  }
}

function zodJsonSchema(schema: z.ZodType): JSONSchema7 {
  const result = normalizeZodJsonSchema(z.toJSONSchema(schema, { io: "input", metadata: zodMetadataRegistry(schema) }))
  if (!isJsonSchemaObject(result)) throw new Error("plugin tool Zod schema produced a non-object JSON Schema")
  const { $defs, ...rest } = result
  return (
    $defs && isJsonSchemaObject($defs) ? { ...rest, definitions: $defs as JSONSchema7["definitions"] } : rest
  ) as JSONSchema7
}

function zodMetadataRegistry(schema: z.ZodType) {
  const registry = z.registry<Record<string, unknown>>()
  const seen = new WeakSet<object>()
  const collect = (value: unknown) => {
    if (typeof value !== "object" || value === null) return
    if (seen.has(value)) return
    seen.add(value)

    if (isZodType(value)) {
      const metadata = typeof value.meta === "function" ? value.meta() : undefined
      const description = typeof value.description === "string" ? value.description : undefined
      const merged = {
        ...(metadata && typeof metadata === "object" ? metadata : {}),
        ...(description ? { description } : {}),
      }
      if (Object.keys(merged).length) registry.add(value, merged)
      collect(value._zod.def)
      return
    }

    for (const item of Object.values(value)) collect(item)
  }
  collect(schema)
  return registry
}

function normalizeZodJsonSchema(value: unknown): unknown {
  if (Array.isArray(value)) return value.map((item) => normalizeZodJsonSchema(item))
  if (typeof value !== "object" || value === null) return value
  return Object.fromEntries(
    Object.entries(value)
      .filter((entry) =>
        (entry[0] === "exclusiveMaximum" || entry[0] === "exclusiveMinimum") && typeof entry[1] === "boolean"
          ? false
          : true,
      )
      .map(([key, item]) => [key, normalizeZodJsonSchema(item)]),
  )
}

function isJsonSchemaObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function isPathWithinDirectory(candidatePath: string, rootPath: string): boolean {
  const relative = path.relative(rootPath, candidatePath)
  if (relative === "" || relative === ".") return true
  return !relative.startsWith("..") && !path.isAbsolute(relative)
}

export * as ToolRegistry from "./registry"
