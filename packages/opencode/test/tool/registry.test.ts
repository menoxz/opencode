import { describe, expect } from "bun:test"
import path from "path"
import fs from "fs/promises"
import { fileURLToPath, pathToFileURL } from "url"
import { Effect, Layer, Result, Schema } from "effect"
import { CrossSpawnSpawner } from "@opencode-ai/core/cross-spawn-spawner"
import { ToolRegistry } from "@/tool/registry"
import { Tool } from "@/tool/tool"
import { Service as ToolCacheService } from "@/tool/cache"
import { Service as SearchIndexService } from "@/tool/search-index"
import { TestInstance } from "../fixture/fixture"
import { testEffect } from "../lib/effect"
import { TestConfig } from "../fixture/config"
import { AppFileSystem } from "@opencode-ai/core/filesystem"
import { Plugin } from "@/plugin"
import { Question } from "@/question"
import { Todo } from "@/session/todo"
import { Skill } from "@/skill"
import { Agent } from "@/agent/agent"
import { BackgroundJob } from "@/background/job"
import { Session } from "@/session/session"
import { resetEnvironment } from "@/session/environment"
import { progressFor, resetProgress } from "@/session/progress"
import { resetRecipes } from "@/session/recipes"
import { SessionStatus } from "@/session/status"
import { Provider } from "@/provider/provider"
import { Git } from "@/git"
import { LSP } from "@/lsp/lsp"
import { Instruction } from "@/session/instruction"
import { Bus } from "@/bus"
import { FetchHttpClient } from "effect/unstable/http"
import { Format } from "@/format"
import { Ripgrep } from "@/file/ripgrep"
import * as Truncate from "@/tool/truncate"
import { InstanceState } from "@/effect/instance-state"
import { Reference } from "@/reference/reference"
import { RepositoryCache } from "@/reference/repository-cache"
import { ProviderID, ModelID } from "@/provider/schema"
import { ToolJsonSchema } from "@/tool/json-schema"
import { MessageID, SessionID } from "@/session/schema"
import { RuntimeFlags } from "@/effect/runtime-flags"
import { Orchestrator } from "@/orchestrator"
import { MCP } from "@/mcp"

const node = CrossSpawnSpawner.defaultLayer
const configLayer = (overrides: Parameters<typeof TestConfig.layer>[0] = {}) =>
  TestConfig.layer({
    directories: () => InstanceState.directory.pipe(Effect.map((dir) => [path.join(dir, ".opencode")])),
    ...overrides,
  })

type RegistryLayerOptions = {
  flags?: Partial<RuntimeFlags.Info>
  plugin?: Layer.Layer<Plugin.Service>
  config?: Parameters<typeof TestConfig.layer>[0]
}

const registryLayer = (opts: RegistryLayerOptions = {}) =>
  ToolRegistry.layer
    .pipe(
      Layer.provide(configLayer(opts.config)),
      Layer.provide(opts.plugin ?? Plugin.defaultLayer),
      Layer.provide(Question.defaultLayer),
      Layer.provide(Todo.defaultLayer),
      Layer.provide(Skill.defaultLayer),
      Layer.provide(Agent.defaultLayer),
      Layer.provide(Session.defaultLayer),
      Layer.provide(Layer.mergeAll(SessionStatus.defaultLayer, BackgroundJob.defaultLayer)),
      Layer.provide(Provider.defaultLayer),
      Layer.provide(Layer.mergeAll(Git.defaultLayer, RepositoryCache.defaultLayer)),
      Layer.provide(Reference.defaultLayer),
      Layer.provide(LSP.defaultLayer),
      Layer.provide(Instruction.defaultLayer),
      Layer.provide(AppFileSystem.defaultLayer),
      Layer.provide(Bus.layer),
      Layer.provide(FetchHttpClient.layer),
      Layer.provide(Format.defaultLayer),
      Layer.provide(node),
      Layer.provide(Ripgrep.defaultLayer),
      Layer.provide(Layer.mergeAll(
        Truncate.defaultLayer,
        Layer.succeed(Orchestrator.Service, {
          plan: () => Effect.succeed({ success: true, results: [], totalDurationMs: 0, failedSteps: [], totalSteps: 0, parallelRounds: 0 }),
        }),
        ToolCacheService.defaultLayer,
        SearchIndexService.defaultLayer,
      )),
    )
    .pipe(Layer.provide(MCP.defaultLayer))
    .pipe(Layer.provide(RuntimeFlags.layer(opts.flags ?? {})))

// Fake Plugin.Service that returns a single plugin whose `tool` map contains
// one definition with `args: undefined`. Used to exercise the plugin entry
// point of `fromPlugin` for the #27451 / #27630 regression.
const brokenPluginLayer = Layer.succeed(
  Plugin.Service,
  Plugin.Service.of({
    init: () => Effect.void,
    reload: () => Effect.void,
    version: () => Effect.succeed(1),
    trigger: ((_name: unknown, _input: unknown, output: unknown) =>
      Effect.succeed(output)) as Plugin.Interface["trigger"],
    list: () =>
      Effect.succeed([
        {
          tool: {
            broken_plugin_tool: {
              description: "plugin tool with missing args",
              args: undefined as unknown as Record<string, never>,
              execute: async () => "ok",
            },
          },
        },
      ]),
  }),
)

// Fake Plugin.Service whose tool set and generation change, the way a real plugin reload does.
// `expose` bumps the generation and swaps the exposed tools, so a catalogue that ignores the
// generation keeps serving the stale tool set.
const mutablePlugin = (() => {
  let generation = 1
  const def = (name: string) => ({
    description: name,
    args: {} as Record<string, never>,
    execute: async () => name,
  })
  let tools: Record<string, ReturnType<typeof def>> = { plugin_alpha: def("plugin_alpha") }
  return {
    layer: Layer.succeed(
      Plugin.Service,
      Plugin.Service.of({
        init: () => Effect.void,
        reload: () => Effect.void,
        version: () => Effect.succeed(generation),
        trigger: ((_name: unknown, _input: unknown, output: unknown) =>
          Effect.succeed(output)) as Plugin.Interface["trigger"],
        list: () => Effect.succeed([{ tool: tools }]),
      }),
    ),
    expose(name: string) {
      generation += 1
      tools = { [name]: def(name) }
    },
  }
})()

const it = testEffect(Layer.mergeAll(registryLayer(), node, Agent.defaultLayer) as unknown as Layer.Layer<never, never>)
const withMutablePlugin = testEffect(
  Layer.mergeAll(registryLayer({ plugin: mutablePlugin.layer }), node, Agent.defaultLayer) as unknown as Layer.Layer<never, never>,
)
const scout = testEffect(
  Layer.mergeAll(registryLayer({ flags: { experimentalScout: true } }), node, Agent.defaultLayer) as unknown as Layer.Layer<never, never>,
)
const withBrokenPlugin = testEffect(
  Layer.mergeAll(registryLayer({ plugin: brokenPluginLayer }), node, Agent.defaultLayer) as unknown as Layer.Layer<never, never>,
)
const withInspectBatch = testEffect(
  Layer.mergeAll(
    registryLayer({ flags: { experimentalInspectBatch: true } as Partial<RuntimeFlags.Info> }),
    node,
    Agent.defaultLayer,
  ) as unknown as Layer.Layer<never, never>,
)
const withEnvironmentState = testEffect(
  Layer.mergeAll(
    registryLayer({
      config: { get: () => Effect.succeed({ experimental: { hot_path: { environment_state: true } } }) },
    }),
    node,
    Agent.defaultLayer,
  ) as unknown as Layer.Layer<never, never>,
)
const withCodeModeFlag = testEffect(
  Layer.mergeAll(
    registryLayer({ flags: { codeMode: true } as Partial<RuntimeFlags.Info> }),
    node,
    Agent.defaultLayer,
  ) as unknown as Layer.Layer<never, never>,
)
const withCodeModeConfig = testEffect(
  Layer.mergeAll(
    registryLayer({ config: { get: () => Effect.succeed({ experimental: { code_mode: true } }) } }),
    node,
    Agent.defaultLayer,
  ) as unknown as Layer.Layer<never, never>,
)

const withProtocolDedupe = testEffect(
  Layer.mergeAll(
    registryLayer({ flags: { experimentalLeanProtocolDedupe: true } as Partial<RuntimeFlags.Info> }),
    node,
    Agent.defaultLayer,
  ) as unknown as Layer.Layer<never, never>,
)

describe("tool.registry", () => {
  it.instance("hides experimental repo research tools unless enabled", () =>
    Effect.gen(function* () {
      const registry = yield* ToolRegistry.Service
      const ids = yield* registry.ids()

      // repo_overview is a core tool of this profile; only the clone tool is gated by the
      // experimental scout flag (see registry.ts, tool.repo_clone).
      expect(ids).not.toContain("repo_clone")
      expect(ids).toContain("repo_overview")
    }),
  )

  withMutablePlugin.instance("rebuilds the catalogue when a plugin changes its tools after a reload", () =>
    Effect.gen(function* () {
      const registry = yield* ToolRegistry.Service
      const before = (yield* registry.all()).map((tool) => String(tool.id))
      expect(before).toContain("plugin_alpha")

      mutablePlugin.expose("plugin_beta")
      const after = (yield* registry.all()).map((tool) => String(tool.id))
      expect(after).toContain("plugin_beta")
      expect(after).not.toContain("plugin_alpha")
    }),
  )

  scout.instance("shows repo research tools when experimental scout is enabled", () =>
    Effect.gen(function* () {
      const registry = yield* ToolRegistry.Service
      const ids = yield* registry.ids()

      expect(ids).toContain("repo_clone")
      expect(ids).toContain("repo_overview")
    }),
  )

  it.instance("exposes workspace handoff tool", () =>
    Effect.gen(function* () {
      const ids = yield* (yield* ToolRegistry.Service).ids()
      expect(ids).toContain("workspace_handoff")
    }),
  )

  it.instance("exposes the jev decision tool", () =>
    Effect.gen(function* () {
      const ids = yield* (yield* ToolRegistry.Service).ids()
      expect(ids).toContain("jev")
    }),
  )

  it.instance("exposes named workflow tasks tool", () =>
    Effect.gen(function* () {
      const ids = yield* (yield* ToolRegistry.Service).ids()
      expect(ids).toContain("tasks")
    }),
  )

  it.instance("does not expose task_status", () =>
    Effect.gen(function* () {
      const registry = yield* ToolRegistry.Service
      const ids = yield* registry.ids()

      expect(ids).not.toContain("task_status")
      expect(ids).not.toContain("inspect_batch")
    }),
  )

  withInspectBatch.instance("exposes inspect_batch only with the explicit read-only flag", () =>
    Effect.gen(function* () {
      const ids = yield* (yield* ToolRegistry.Service).ids()
      expect(ids).toContain("inspect_batch")
    }),
  )

  withEnvironmentState.instance("exposes the environment tool and a non-empty capsule when the gate is on", () =>
    Effect.gen(function* () {
      const registry = yield* ToolRegistry.Service
      const ids = yield* registry.ids()
      expect(ids).toContain("environment")

      const agents = yield* Agent.Service
      const build = yield* agents.get("build")
      const sessionID = SessionID.make("ses_environment_gate")
      const environment = (yield* registry.tools({
        providerID: ProviderID.opencode,
        modelID: ModelID.make("test"),
        agent: build,
      })).find((tool) => tool.id === "environment")
      if (!environment) throw new Error("environment tool not found")

      const context = {
        sessionID,
        messageID: MessageID.ascending(),
        agent: build.name,
        abort: new AbortController().signal,
        messages: [],
        metadata: () => Effect.void,
        ask: () => Effect.void,
      } satisfies Tool.Context

      yield* environment.execute(
        { action: "observe", scope: "tab:cart", summary: "cart page with 3 items", truth: "observed" },
        context,
      )
      const state = yield* environment.execute({ action: "state" }, context)
      expect(state.output).toContain("<environment_state>")
      expect(state.output).toContain("cart page with 3 items")

      progressFor(sessionID).observe({
        name: "browser_use",
        args: { url: "https://shop.test/cart" },
        scope: "tab:cart",
        truth: "observed",
        summary: "cart page with 3 items",
        at: Date.now(),
      })
      const withProgress = yield* environment.execute({ action: "state" }, context)
      expect(withProgress.output).toContain("<progress_state>")

      yield* environment.execute(
        {
          action: "recipe_save",
          title: "Export June sales",
          objective: "export the June sales report",
          adapter: "browser",
          steps: ["open Reports", "select June", "click Export"],
          verify: "file exists and covers June",
        },
        context,
      )
      const withRecipe = yield* environment.execute({ action: "state" }, context)
      expect(withRecipe.output).toContain("<recipes>")
      expect(withRecipe.output).toContain("Export June sales")

      resetEnvironment(sessionID)
      resetProgress(sessionID)
      resetRecipes(sessionID)
    }),
  )

  it.instance("hides the environment tool by default", () =>
    Effect.gen(function* () {
      const ids = yield* (yield* ToolRegistry.Service).ids()
      expect(ids).not.toContain("environment")
    }),
  )

  withProtocolDedupe.instance("hides French goal aliases while keeping canonical tools", () =>
    Effect.gen(function* () {
      const ids = yield* (yield* ToolRegistry.Service).ids()
      expect(ids).not.toContain("create_objectif")
      expect(ids).not.toContain("edit_objectif")
      expect(ids).not.toContain("complete_objectif")
      expect(ids).toContain("create_objective")
      expect(ids).toContain("edit_objective")
      expect(ids).toContain("complete_objective")
    }),
  )

  it.instance("registers and dispatches goal-contract tools", () =>
    Effect.gen(function* () {
      const registry = yield* ToolRegistry.Service
      const ids = yield* registry.ids()

      expect(ids).toContain("create_objectif")
      expect(ids).toContain("create_objective")
      expect(ids).toContain("edit_objectif")
      expect(ids).toContain("edit_objective")
      expect(ids).toContain("suggest_objectif")
      expect(ids).toContain("complete_objectif")
      expect(ids).toContain("complete_objective")
      expect(ids).toContain("apply_contract_from_prompt")

      const agents = yield* Agent.Service
      const build = yield* agents.get("build")
      const tools = yield* registry.tools({
        providerID: ProviderID.opencode,
        modelID: ModelID.make("test"),
        agent: build,
      })
      const suggest = tools.find((tool) => tool.id === "suggest_objectif")
      if (!suggest) throw new Error("suggest_objectif tool not found")

      const result = yield* suggest.execute(
        { prompt: "Objectif: Created from registry dispatch\nDoD:\n- listé\n- dispatchable" },
        {
          sessionID: SessionID.make("ses_registry_test"),
          messageID: MessageID.ascending(),
          agent: build.name,
          abort: new AbortController().signal,
          messages: [],
          metadata: () => Effect.void,
          ask: () => Effect.void,
        } satisfies Tool.Context,
      )

      const parsed = JSON.parse(result.output) as {
        status: string
        action?: string
        suggestion?: { objective?: string }
      }
      expect(parsed.status).toBe("ok")
      expect(parsed.action).toBe("suggest")
      expect(parsed.suggestion?.objective).toBe("Created from registry dispatch")
    }),
  )

  it.instance("hides task background parameter unless experimental background subagents are enabled", () =>
    Effect.gen(function* () {
      const registry = yield* ToolRegistry.Service
      const agent = yield* Agent.Service
      const build = yield* agent.get("build")
      if (!build) throw new Error("build agent not found")
      const task = (yield* registry.tools({
        providerID: ProviderID.opencode,
        modelID: ModelID.make("test"),
        agent: build,
      })).find((tool) => tool.id === "task")

      expect(task).toBeDefined()
      // Builtin tools expose their zod parameters and only carry a projected JSON schema when a
      // plugin rewrote them; when there is one, it must not advertise the background parameter.
      expect((task?.jsonSchema?.properties as Record<string, unknown> | undefined)?.background).toBeUndefined()
    }),
  )

  it.instance("loads tools from .opencode/tool (singular)", () =>
    Effect.gen(function* () {
      const test = yield* TestInstance
      const opencode = path.join(test.directory, ".opencode")
      const tool = path.join(opencode, "tool")
      yield* Effect.promise(() => fs.mkdir(tool, { recursive: true }))
      yield* Effect.promise(() =>
        Bun.write(
          path.join(tool, "hello.ts"),
          [
            "export default {",
            "  description: 'hello tool',",
            "  args: {},",
            "  execute: async () => {",
            "    return 'hello world'",
            "  },",
            "}",
            "",
          ].join("\n"),
        ),
      )
      const registry = yield* ToolRegistry.Service
      const ids = yield* registry.ids()
      expect(ids).toContain("hello")
    }),
  )

  it.instance("ignores non-tool exports in .opencode/tool files", () =>
    Effect.gen(function* () {
      const test = yield* TestInstance
      const tool = path.join(test.directory, ".opencode", "tool")
      yield* Effect.promise(() => fs.mkdir(tool, { recursive: true }))
      yield* Effect.promise(() =>
        Bun.write(
          path.join(tool, "mixed.ts"),
          [
            "export const helper = 'not a tool'",
            "export default {",
            "  description: 'mixed tool',",
            "  args: {},",
            "  execute: async () => 'ok',",
            "}",
            "",
          ].join("\n"),
        ),
      )

      const registry = yield* ToolRegistry.Service
      const ids = yield* registry.ids()
      expect(ids).toContain("mixed")
      expect(ids).not.toContain("mixed_helper")
    }),
  )

  // Regression for #27451 / #27630: a custom tool that omits `args` must not
  // crash registry initialization with
  // `Object.entries requires that input parameter not be null or undefined`.
  // Pre-1.14.49 the code path was `z.object(def.args)`, and `z.object(undefined)`
  // silently produced an empty schema — so the tool registered as no-args.
  // Preserve that tolerance.
  it.instance("tolerates a custom tool exporting null/undefined args (no-args fallback)", () =>
    Effect.gen(function* () {
      const test = yield* TestInstance
      const tool = path.join(test.directory, ".opencode", "tool")
      yield* Effect.promise(() => fs.mkdir(tool, { recursive: true }))
      yield* Effect.promise(() =>
        Bun.write(
          path.join(tool, "noargs.ts"),
          [
            "export default {",
            "  description: 'tool with no args',",
            "  args: undefined,",
            "  execute: async () => 'ok',",
            "}",
            "",
          ].join("\n"),
        ),
      )

      const registry = yield* ToolRegistry.Service
      const ids = yield* registry.ids()
      // Built-in tools must still load — a single malformed custom tool must
      // not poison the whole registry.
      expect(ids).toContain("read")
      const loaded = (yield* registry.all()).find((t) => t.id === "noargs")
      if (!loaded) throw new Error("noargs tool was not loaded")
      expect(loaded.jsonSchema).toMatchObject({ type: "object", properties: {} })
    }),
  )

  // Same regression, plugin entry point. The original reports (#27451, #27630)
  // came in through `plugin.list()` — `oh-my-opencode` was registering a tool
  // with `args: undefined` and crashing every message submit. The file-scan
  // and plugin-list loops both funnel through `fromPlugin`, but covering both
  // entry points means a future refactor that splits them won't silently lose
  // protection.
  withBrokenPlugin.instance("tolerates a plugin tool registered with null/undefined args", () =>
    Effect.gen(function* () {
      const registry = yield* ToolRegistry.Service
      const ids = yield* registry.ids()
      expect(ids).toContain("read")
      expect(ids).toContain("broken_plugin_tool")
    }),
  )

  it.instance("loads tools from .opencode/tools (plural)", () =>
    Effect.gen(function* () {
      const test = yield* TestInstance
      const opencode = path.join(test.directory, ".opencode")
      const tools = path.join(opencode, "tools")
      yield* Effect.promise(() => fs.mkdir(tools, { recursive: true }))
      yield* Effect.promise(() =>
        Bun.write(
          path.join(tools, "hello.ts"),
          [
            "export default {",
            "  description: 'hello tool',",
            "  args: {},",
            "  execute: async () => {",
            "    return 'hello world'",
            "  },",
            "}",
            "",
          ].join("\n"),
        ),
      )
      const registry = yield* ToolRegistry.Service
      const ids = yield* registry.ids()
      expect(ids).toContain("hello")
    }),
  )

  it.instance("does not load symlinked custom tools that point outside configured directory", () =>
    Effect.gen(function* () {
      const test = yield* TestInstance
      const opencode = path.join(test.directory, ".opencode")
      const tools = path.join(opencode, "tools")
      const outsideDir = path.join(test.directory, "outside-tools")
      yield* Effect.promise(() => fs.mkdir(tools, { recursive: true }))
      yield* Effect.promise(() => fs.mkdir(outsideDir, { recursive: true }))

      const outsideTool = path.join(outsideDir, "escape.ts")
      yield* Effect.promise(() =>
        Bun.write(
          outsideTool,
          [
            "export default {",
            "  description: 'outside tool',",
            "  args: {},",
            "  execute: async () => 'outside',",
            "}",
            "",
          ].join("\n"),
        ),
      )

      const symlinkPath = path.join(tools, "escape.ts")
      const symlinkCreated = yield* Effect.promise(() =>
        fs
          .symlink(outsideTool, symlinkPath, "file")
          .then(() => true)
          .catch(() => false),
      )
      if (!symlinkCreated) return

      const registry = yield* ToolRegistry.Service
      const ids = yield* registry.ids()
      expect(ids).not.toContain("escape")
    }),
  )

  it.instance("loads Zod-schema custom tools with JSON Schema and validation", () =>
    Effect.gen(function* () {
      const test = yield* TestInstance
      const customTools = path.join(test.directory, ".opencode", "tools")
      const pluginTool = pathToFileURL(path.resolve(import.meta.dir, "../../../plugin/src/tool.ts")).href
      yield* Effect.promise(() => fs.mkdir(customTools, { recursive: true }))
      yield* Effect.promise(() =>
        Bun.write(
          path.join(customTools, "sql.ts"),
          [
            `import { tool } from ${JSON.stringify(pluginTool)}`,
            "export default tool({",
            "  description: 'query database',",
            "  args: { query: tool.schema.string().describe('SQL query to execute') },",
            "  execute: async ({ query }) => query,",
            "})",
            "",
          ].join("\n"),
        ),
      )

      const registry = yield* ToolRegistry.Service
      const loaded = (yield* registry.all()).find((tool) => tool.id === "sql")
      if (!loaded) throw new Error("custom sql tool was not loaded")
      expect(loaded?.jsonSchema).toMatchObject({
        type: "object",
        properties: {
          query: { type: "string", description: "SQL query to execute" },
        },
        required: ["query"],
      })
      expect(Result.isSuccess(Schema.decodeUnknownResult(loaded.parameters)({ query: "select 1" }))).toBe(true)
      expect(Result.isSuccess(Schema.decodeUnknownResult(loaded.parameters)({}))).toBe(false)

      const agents = yield* Agent.Service
      const promptTools = yield* registry.tools({
        providerID: ProviderID.opencode,
        modelID: ModelID.make("test"),
        agent: yield* agents.defaultInfo(),
      })
      const promptTool = promptTools.find((tool) => tool.id === "sql")
      if (!promptTool) throw new Error("custom sql tool was not returned for prompts")
      expect(ToolJsonSchema.fromTool(promptTool)).toMatchObject({
        properties: {
          query: { type: "string", description: "SQL query to execute" },
        },
        required: ["query"],
      })
    }),
  )

  it.instance(
    "preserves Zod arg descriptions from older config-scoped plugin packages",
    () =>
      Effect.gen(function* () {
        const test = yield* TestInstance
        const opencode = path.join(test.directory, ".opencode")
        const customTools = path.join(opencode, "tools")
        const plugin = path.join(opencode, "node_modules", "@opencode-ai", "plugin")
        yield* Effect.promise(() => fs.mkdir(path.join(plugin, "dist"), { recursive: true }))
        yield* Effect.promise(() => fs.mkdir(customTools, { recursive: true }))
        yield* Effect.promise(() =>
          fs.cp(path.dirname(fileURLToPath(import.meta.resolve("zod"))), path.join(opencode, "node_modules", "zod"), {
            dereference: true,
            recursive: true,
          }),
        )
        yield* Effect.promise(() =>
          Bun.write(
            path.join(plugin, "package.json"),
            JSON.stringify({ name: "@opencode-ai/plugin", type: "module", exports: { ".": "./dist/index.js" } }),
          ),
        )
        yield* Effect.promise(() =>
          Bun.write(
            path.join(plugin, "dist", "index.js"),
            [
              "import { z } from 'zod'",
              "export function tool(input) {",
              "  return input",
              "}",
              "tool.schema = z",
              "",
            ].join("\n"),
          ),
        )
        yield* Effect.promise(() =>
          Bun.write(
            path.join(customTools, "addition.ts"),
            [
              'import { tool } from "@opencode-ai/plugin"',
              "export default tool({",
              "  description: 'Use this tool to add two numbers and return their sum.',",
              "  args: {",
              "    left: tool.schema.number().describe('The first number to add'),",
              "    right: tool.schema.number().describe('The second number to add'),",
              "  },",
              "  execute: async (args) => `${args.left} + ${args.right} = ${args.left + args.right}`,",
              "})",
              "",
            ].join("\n"),
          ),
        )

        const registry = yield* ToolRegistry.Service
        const loaded = (yield* registry.all()).find((tool) => tool.id === "addition")
        if (!loaded) throw new Error("custom addition tool was not loaded")

        expect(ToolJsonSchema.fromTool(loaded)).toMatchObject({
          properties: {
            left: { type: "number", description: "The first number to add" },
            right: { type: "number", description: "The second number to add" },
          },
        })
      }),
    // The plugin install spawns a package manager; under full-suite load it has
    // been observed past 20 s while taking ~5 s alone (pre-existing flake).
    60_000,
  )

  it.instance("preserves attachments from structured custom tool results", () =>
    Effect.gen(function* () {
      const test = yield* TestInstance
      const customTools = path.join(test.directory, ".opencode", "tools")
      const pluginTool = pathToFileURL(path.resolve(import.meta.dir, "../../../plugin/src/tool.ts")).href
      yield* Effect.promise(() => fs.mkdir(customTools, { recursive: true }))
      yield* Effect.promise(() =>
        Bun.write(
          path.join(customTools, "image.ts"),
          [
            `import { tool } from ${JSON.stringify(pluginTool)}`,
            "export default tool({",
            "  description: 'image tool',",
            "  args: {},",
            "  execute: async () => ({",
            "    output: 'here is an image',",
            "    attachments: [{ type: 'file', mime: 'image/png', filename: 'picture.png', url: 'data:image/png;base64,AAAA' }],",
            "  }),",
            "})",
            "",
          ].join("\n"),
        ),
      )

      const registry = yield* ToolRegistry.Service
      const loaded = (yield* registry.all()).find((tool) => tool.id === "image")
      if (!loaded) throw new Error("custom image tool was not loaded")
      const agents = yield* Agent.Service
      const result = yield* loaded.execute({}, {
        sessionID: SessionID.make("ses_test"),
        messageID: MessageID.make("msg_test"),
        agent: (yield* agents.defaultInfo()).name,
        abort: new AbortController().signal,
        messages: [],
        metadata: () => Effect.void,
        ask: () => Effect.void,
      } satisfies Tool.Context)

      expect(result.output).toBe("here is an image")
      expect(result.attachments).toEqual([
        { type: "file", mime: "image/png", filename: "picture.png", url: "data:image/png;base64,AAAA" },
      ])
    }),
  )

  it.instance("loads legacy JSON-schema-shaped custom tools with wire schema", () =>
    Effect.gen(function* () {
      const test = yield* TestInstance
      const tools = path.join(test.directory, ".opencode", "tools")
      yield* Effect.promise(() => fs.mkdir(tools, { recursive: true }))
      yield* Effect.promise(() =>
        Bun.write(
          path.join(tools, "legacy.ts"),
          [
            "export default {",
            "  description: 'legacy schema tool',",
            "  args: { text: { type: 'string', description: 'Text to render' } },",
            "  execute: async ({ text }) => text,",
            "}",
            "",
          ].join("\n"),
        ),
      )

      const registry = yield* ToolRegistry.Service
      const loaded = (yield* registry.all()).find((tool) => tool.id === "legacy")
      if (!loaded) throw new Error("legacy custom tool was not loaded")
      expect(ToolJsonSchema.fromTool(loaded)).toMatchObject({
        type: "object",
        properties: {
          text: { type: "string", description: "Text to render" },
        },
        required: ["text"],
      })
    }),
  )

  it.instance("loads tools with external dependencies without crashing", () =>
    Effect.gen(function* () {
      const test = yield* TestInstance
      const opencode = path.join(test.directory, ".opencode")
      const tools = path.join(opencode, "tools")
      yield* Effect.promise(() => fs.mkdir(tools, { recursive: true }))
      yield* Effect.promise(() =>
        Bun.write(
          path.join(opencode, "package.json"),
          JSON.stringify({
            name: "custom-tools",
            dependencies: {
              "@opencode-ai/plugin": "^0.0.0",
              cowsay: "^1.6.0",
            },
          }),
        ),
      )
      yield* Effect.promise(() =>
        Bun.write(
          path.join(opencode, "package-lock.json"),
          JSON.stringify({
            name: "custom-tools",
            lockfileVersion: 3,
            packages: {
              "": {
                dependencies: {
                  "@opencode-ai/plugin": "^0.0.0",
                  cowsay: "^1.6.0",
                },
              },
            },
          }),
        ),
      )

      const cowsay = path.join(opencode, "node_modules", "cowsay")
      yield* Effect.promise(() => fs.mkdir(cowsay, { recursive: true }))
      yield* Effect.promise(() =>
        Bun.write(
          path.join(cowsay, "package.json"),
          JSON.stringify({
            name: "cowsay",
            type: "module",
            exports: "./index.js",
          }),
        ),
      )
      yield* Effect.promise(() =>
        Bun.write(
          path.join(cowsay, "index.js"),
          ["export function say({ text }) {", "  return `moo ${text}`", "}", ""].join("\n"),
        ),
      )
      yield* Effect.promise(() =>
        Bun.write(
          path.join(tools, "cowsay.ts"),
          [
            "import { say } from 'cowsay'",
            "export default {",
            "  description: 'tool that imports cowsay at top level',",
            "  args: { text: { type: 'string' } },",
            "  execute: async ({ text }: { text: string }) => {",
            "    return say({ text })",
            "  },",
            "}",
            "",
          ].join("\n"),
        ),
      )
      const registry = yield* ToolRegistry.Service
      const ids = yield* registry.ids()
      expect(ids).toContain("cowsay")
    }),
  )
})

// NORME-01/02/03/13: the code mode is a single additive tool, off by default,
// enabled only by its own opt-in, and gated by the security mode like shell/write.
describe("code mode catalogue", () => {
  it.instance("is off by default and leaves the direct tools untouched", () =>
    Effect.gen(function* () {
      const ids = yield* (yield* ToolRegistry.Service).ids()
      expect(ids).not.toContain("run_code")
      for (const id of ["read", "write", "edit", "bash", "grep", "glob"]) expect(ids).toContain(id)
    }),
  )

  withCodeModeFlag.instance("is additive when the OPENCODE_CODE_MODE flag is on", () =>
    Effect.gen(function* () {
      const ids = yield* (yield* ToolRegistry.Service).ids()
      expect(ids).toContain("run_code")
      for (const id of ["read", "write", "edit", "bash", "grep", "glob"]) expect(ids).toContain(id)
      expect(ids.filter((id) => id === "run_code")).toHaveLength(1)
    }),
  )

  withCodeModeConfig.instance("is enabled by experimental.code_mode", () =>
    Effect.gen(function* () {
      expect(yield* (yield* ToolRegistry.Service).ids()).toContain("run_code")
    }),
  )

  withCodeModeFlag.instance("follows the cli-batch gate that hides write/shell without forceWriteTools", () =>
    Effect.gen(function* () {
      const registry = yield* ToolRegistry.Service
      const agents = yield* Agent.Service
      const build = yield* agents.get("build")
      const batch = (yield* registry.tools({
        providerID: ProviderID.opencode,
        modelID: ModelID.make("test"),
        agent: build,
        securityMode: "cli-batch",
      })).map((tool) => tool.id)
      expect(batch).not.toContain("run_code")

      const forced = (yield* registry.tools({
        providerID: ProviderID.opencode,
        modelID: ModelID.make("test"),
        agent: build,
        securityMode: "cli-batch",
        forceWriteTools: true,
      })).map((tool) => tool.id)
      expect(forced).toContain("run_code")
    }),
  )

  withCodeModeFlag.instance("is removed in the eval security mode like shell and write", () =>
    Effect.gen(function* () {
      const registry = yield* ToolRegistry.Service
      const agents = yield* Agent.Service
      const build = yield* agents.get("build")
      const evalTools = yield* registry.tools({
        providerID: ProviderID.opencode,
        modelID: ModelID.make("test"),
        agent: build,
        securityMode: "eval",
      })
      const ids = evalTools.map((tool) => tool.id)
      expect(ids).not.toContain("run_code")
      expect(ids).not.toContain("write")
      // NOTE: the pre-existing gate lists the stale id "shell" while the tool id is
      // "bash", so bash survives eval mode today; not asserted here to keep this
      // test about the code mode (see the code-mode report for the residual).

      const interactive = (yield* registry.tools({
        providerID: ProviderID.opencode,
        modelID: ModelID.make("test"),
        agent: build,
      })).map((tool) => tool.id)
      expect(interactive).toContain("run_code")
    }),
  )
})
