import { afterEach, beforeEach, describe, expect } from "bun:test"
import { Cause, Effect, Exit, Layer, Stream } from "effect"
import path from "path"
import { mkdtempSync, promises as nodeFs } from "node:fs"
import { tmpdir } from "node:os"
import { spawnSync } from "node:child_process"
import { Agent } from "../../src/agent/agent"
import { CrossSpawnSpawner } from "@opencode-ai/core/cross-spawn-spawner"
import { AppFileSystem } from "@opencode-ai/core/filesystem"
import { Global } from "@opencode-ai/core/global"
import { Config } from "@/config/config"
import { RuntimeFlags } from "@/effect/runtime-flags"
import { LSP } from "@/lsp/lsp"
import { Permission } from "../../src/permission"
import { SessionID, MessageID } from "../../src/session/schema"
import { Instruction } from "../../src/session/instruction"
import { ReadTool } from "../../src/tool/read"
import { WriteTool } from "../../src/tool/write"
import { EditTool } from "../../src/tool/edit"
import { ApplyPatchTool } from "../../src/tool/apply_patch"
import { Bus } from "../../src/bus"
import { Format } from "../../src/format"
import { Service as ToolCacheService } from "../../src/tool/cache"
import { ReadLedger } from "@/tool/read-ledger"
import { Truncate } from "@/tool/truncate"
import { Tool } from "@/tool/tool"
import { Filesystem } from "@/util/filesystem"
import { disposeAllInstances, provideInstance, TestInstance, tmpdirScoped } from "../fixture/fixture"
import { testEffect } from "../lib/effect"
import { Reference } from "@/reference/reference"
import { TextReader, Uint8ArrayReader, Uint8ArrayWriter, ZipWriter } from "@zip.js/zip.js"
import { RepositoryCache } from "@/reference/repository-cache"

const FIXTURES_DIR = path.join(import.meta.dir, "fixtures")

// The ledger snapshots into the state dir by default: keep test runs out of it.
process.env.OPENCODE_READ_LEDGER_DIR = mkdtempSync(path.join(tmpdir(), "opencode-read-test-"))

afterEach(async () => {
  await disposeAllInstances()
})

// Every test here shares one session id, and content dedup keys on the content.
beforeEach(() => {
  ReadLedger.reset()
})

const ctx = {
  sessionID: SessionID.make("ses_test"),
  messageID: MessageID.make("msg_test"),
  callID: "",
  agent: "build",
  abort: AbortSignal.any([]),
  messages: [],
  metadata: () => Effect.void,
  ask: () => Effect.void,
}

const referenceLayer = (flags: Partial<RuntimeFlags.Info> = {}) =>
  Reference.layer.pipe(
    Layer.provide(Config.defaultLayer),
    Layer.provide(RepositoryCache.defaultLayer),
    Layer.provide(RuntimeFlags.layer(flags)),
  )

const readLayer = (flags: Partial<RuntimeFlags.Info> = {}) =>
  Layer.mergeAll(
    Agent.defaultLayer,
    AppFileSystem.defaultLayer,
    CrossSpawnSpawner.defaultLayer,
    Instruction.defaultLayer,
    LSP.defaultLayer,
    referenceLayer(flags),
    Truncate.defaultLayer,
    ToolCacheService.defaultLayer,
  )

const it = testEffect(readLayer())
const scout = testEffect(readLayer({ experimentalScout: true }))

// The produced-content axis is only reachable through the writing tools, so its
// end-to-end proof runs write and read on one runtime.
const producedIt = testEffect(Layer.mergeAll(readLayer(), Bus.layer, Format.defaultLayer, RuntimeFlags.layer({})))

const init = Effect.fn("ReadToolTest.init")(function* () {
  const info = yield* ReadTool
  return yield* info.init()
})

const run = Effect.fn("ReadToolTest.run")(function* (
  args: Tool.InferParameters<typeof ReadTool>,
  next: Tool.Context = ctx,
) {
  const tool = yield* init()
  return yield* tool.execute(args, next)
})

const exec = Effect.fn("ReadToolTest.exec")(function* (
  dir: string,
  args: Tool.InferParameters<typeof ReadTool>,
  next: Tool.Context = ctx,
) {
  return yield* provideInstance(dir)(run(args, next))
})

const fail = Effect.fn("ReadToolTest.fail")(function* (
  dir: string,
  args: Tool.InferParameters<typeof ReadTool>,
  next: Tool.Context = ctx,
) {
  const exit = yield* exec(dir, args, next).pipe(Effect.exit)
  if (Exit.isFailure(exit)) {
    const err = Cause.squash(exit.cause)
    return err instanceof Error ? err : new Error(String(err))
  }
  throw new Error("expected read to fail")
})

const full = (p: string) => (process.platform === "win32" ? Filesystem.normalizePath(p) : p)
const glob = (p: string) =>
  process.platform === "win32" ? Filesystem.normalizePathPattern(p) : p.replaceAll("\\", "/")
const githubBase = <A, E, R>(url: string, self: Effect.Effect<A, E, R>) =>
  Effect.acquireUseRelease(
    Effect.sync(() => {
      const previous = process.env.OPENCODE_REPO_CLONE_GITHUB_BASE_URL
      process.env.OPENCODE_REPO_CLONE_GITHUB_BASE_URL = url
      return previous
    }),
    () => self,
    (previous) =>
      Effect.sync(() => {
        if (previous) process.env.OPENCODE_REPO_CLONE_GITHUB_BASE_URL = previous
        else delete process.env.OPENCODE_REPO_CLONE_GITHUB_BASE_URL
      }),
  )
const git = Effect.fn("ReadToolTest.git")(function* (cwd: string, args: string[]) {
  return yield* Effect.promise(async () => {
    const proc = Bun.spawn(["git", ...args], {
      cwd,
      stdout: "pipe",
      stderr: "pipe",
    })
    const [stdout, stderr, code] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
      proc.exited,
    ])
    if (code !== 0) throw new Error(stderr.trim() || stdout.trim() || `git ${args.join(" ")} failed`)
    return stdout.trim()
  })
})
const put = Effect.fn("ReadToolTest.put")(function* (p: string, content: string | Buffer | Uint8Array) {
  const fs = yield* AppFileSystem.Service
  yield* fs.writeWithDirs(p, content)
})
const load = Effect.fn("ReadToolTest.load")(function* (p: string) {
  const fs = yield* AppFileSystem.Service
  return yield* fs.readFileString(p)
})

const invalidateCache = Effect.fn("ReadToolTest.invalidateCache")(function* (pattern?: string) {
  const cache = yield* ToolCacheService
  return yield* cache.invalidate(pattern)
})
const asks = () => {
  const items: Array<Omit<Permission.Request, "id" | "sessionID" | "tool">> = []
  return {
    items,
    next: {
      ...ctx,
      ask: (req: Omit<Permission.Request, "id" | "sessionID" | "tool">) =>
        Effect.sync(() => {
          items.push(req)
        }),
    },
  }
}

describe("tool.read external_directory permission", () => {
  it.live("caches file reads and returns fresh content after invalidation", () =>
    Effect.gen(function* () {
      const dir = yield* tmpdirScoped()
      const file = path.join(dir, "cached.txt")
      yield* put(file, "first")

      const first = yield* exec(dir, { filePath: file })
      expect(first.output).toContain("first")

      yield* put(file, "second")
      const cached = yield* exec(dir, { filePath: file })
      expect(cached.output).toContain("first")
      expect(cached.output).not.toContain("second")

      yield* invalidateCache(file)
      const fresh = yield* exec(dir, { filePath: file })
      expect(fresh.output).toContain("second")
    }),
  )

  it.live("allows reading absolute path inside project directory", () =>
    Effect.gen(function* () {
      const dir = yield* tmpdirScoped()
      yield* put(path.join(dir, "test.txt"), "hello world")

      const result = yield* exec(dir, { filePath: path.join(dir, "test.txt") })
      expect(result.output).toContain("hello world")
    }),
  )

  it.live("allows reading file in subdirectory inside project directory", () =>
    Effect.gen(function* () {
      const dir = yield* tmpdirScoped()
      yield* put(path.join(dir, "subdir", "test.txt"), "nested content")

      const result = yield* exec(dir, { filePath: path.join(dir, "subdir", "test.txt") })
      expect(result.output).toContain("nested content")
    }),
  )

  it.live("asks for external_directory permission when reading absolute path outside project", () =>
    Effect.gen(function* () {
      const outer = yield* tmpdirScoped()
      const dir = yield* tmpdirScoped({ git: true })
      yield* put(path.join(outer, "secret.txt"), "secret data")

      const { items, next } = asks()

      yield* exec(dir, { filePath: path.join(outer, "secret.txt") }, next)
      const ext = items.find((item) => item.permission === "external_directory")
      expect(ext).toBeDefined()
      expect(ext!.patterns).toContain(glob(path.join(outer, "*")))
    }),
  )

  if (process.platform === "win32") {
    it.live("normalizes read permission paths on Windows", () =>
      Effect.gen(function* () {
        const dir = yield* tmpdirScoped({ git: true })
        yield* put(path.join(dir, "test.txt"), "hello world")

        const { items, next } = asks()
        const target = path.join(dir, "test.txt")
        const alt = target
          .replace(/^[A-Za-z]:/, "")
          .replaceAll("\\", "/")
          .toLowerCase()

        yield* exec(dir, { filePath: alt }, next)
        const read = items.find((item) => item.permission === "read")
        expect(read).toBeDefined()
        expect(read!.patterns).toEqual([path.relative(dir, full(target))])
      }),
    )
  }

  it.live("uses worktree-relative path for read permission so user rules match like edit/write", () =>
    Effect.gen(function* () {
      const dir = yield* tmpdirScoped({ git: true })
      yield* put(path.join(dir, "src", "secret.ts"), "shh")

      const { items, next } = asks()
      yield* exec(dir, { filePath: path.join(dir, "src", "secret.ts") }, next)
      const read = items.find((item) => item.permission === "read")
      expect(read).toBeDefined()
      expect(read!.patterns).toEqual([path.join("src", "secret.ts")])
    }),
  )

  it.live("asks for directory-scoped external_directory permission when reading external directory", () =>
    Effect.gen(function* () {
      const outer = yield* tmpdirScoped()
      const dir = yield* tmpdirScoped({ git: true })
      yield* put(path.join(outer, "external", "a.txt"), "a")

      const { items, next } = asks()

      yield* exec(dir, { filePath: path.join(outer, "external") }, next)
      const ext = items.find((item) => item.permission === "external_directory")
      expect(ext).toBeDefined()
      expect(ext!.patterns).toContain(glob(path.join(outer, "external", "*")))
    }),
  )

  it.live("asks for external_directory permission when reading relative path outside project", () =>
    Effect.gen(function* () {
      const dir = yield* tmpdirScoped({ git: true })

      const { items, next } = asks()

      yield* fail(dir, { filePath: "../outside.txt" }, next)
      const ext = items.find((item) => item.permission === "external_directory")
      expect(ext).toBeDefined()
    }),
  )

  it.live("does not ask for external_directory permission when reading inside project", () =>
    Effect.gen(function* () {
      const dir = yield* tmpdirScoped({ git: true })
      yield* put(path.join(dir, "internal.txt"), "internal content")

      const { items, next } = asks()

      yield* exec(dir, { filePath: path.join(dir, "internal.txt") }, next)
      const ext = items.find((item) => item.permission === "external_directory")
      expect(ext).toBeUndefined()
    }),
  )

  scout.live("does not ask for external_directory permission when reading configured references", () =>
    Effect.gen(function* () {
      const fs = yield* AppFileSystem.Service
      const cache = path.join(Global.Path.repos, "github.com", "opencode-read-reference", "repo")
      yield* fs.remove(cache, { recursive: true }).pipe(Effect.ignore)
      yield* Effect.addFinalizer(() => fs.remove(cache, { recursive: true }).pipe(Effect.ignore))

      const source = yield* tmpdirScoped({ git: true })
      const remoteRoot = yield* tmpdirScoped()
      const remoteDir = path.join(remoteRoot, "opencode-read-reference")
      const remoteRepo = path.join(remoteDir, "repo.git")
      yield* put(path.join(source, "notes.md"), "reference notes")
      yield* git(source, ["add", "."])
      yield* git(source, ["commit", "-m", "add notes"])
      yield* fs.makeDirectory(remoteDir, { recursive: true }).pipe(Effect.orDie)
      yield* git(remoteRoot, ["clone", "--bare", source, remoteRepo])

      const dir = yield* tmpdirScoped({
        git: true,
        config: {
          reference: {
            docs: "opencode-read-reference/repo",
          },
        },
      })

      const { items, next } = asks()
      const result = yield* githubBase(
        `file://${remoteRoot}/`,
        exec(dir, { filePath: path.join(cache, "notes.md") }, next),
      )
      const ext = items.find((item) => item.permission === "external_directory")

      expect(result.output).toContain("reference notes")
      expect(ext).toBeUndefined()
    }),
  )
})

describe("tool.read env file permissions", () => {
  const cases: [string, boolean][] = [
    [".env", true],
    [".env.local", true],
    [".env.production", true],
    [".env.development.local", true],
    [".env.example", false],
    [".envrc", false],
    ["environment.ts", false],
  ]

  for (const agentName of ["build", "plan"] as const) {
    describe(`agent=${agentName}`, () => {
      for (const [filename, shouldAsk] of cases) {
        it.live(`${filename} asks=${shouldAsk}`, () =>
          Effect.gen(function* () {
            const dir = yield* tmpdirScoped()
            yield* put(path.join(dir, filename), "content")

            const asked = yield* provideInstance(dir)(
              Effect.gen(function* () {
                const agent = yield* Agent.Service
                const info = yield* agent.get(agentName)
                let asked = false
                const next = {
                  ...ctx,
                  ask: (req: Omit<Permission.Request, "id" | "sessionID" | "tool">) =>
                    Effect.sync(() => {
                      for (const pattern of req.patterns) {
                        const rule = Permission.evaluate(req.permission, pattern, info.permission)
                        if (rule.action === "ask" && req.permission === "read") {
                          asked = true
                        }
                        if (rule.action === "deny") {
                          throw new Permission.DeniedError({ ruleset: info.permission })
                        }
                      }
                    }),
                }

                yield* run({ filePath: path.join(dir, filename) }, next)
                return asked
              }),
            )

            expect(asked).toBe(shouldAsk)
          }),
        )
      }
    })
  }
})

describe("tool.read truncation", () => {
  it.instance("truncates large file by bytes and sets truncated metadata", () =>
    Effect.gen(function* () {
      const test = yield* TestInstance
      const base = yield* load(path.join(FIXTURES_DIR, "models-api.json"))
      // Above the automatic-continuation ceiling, so the byte cap still applies.
      const target = 300 * 1024
      const content = base.length >= target ? base : base.repeat(Math.ceil(target / base.length))
      yield* put(path.join(test.directory, "large.json"), content)

      const result = yield* run({ filePath: path.join(test.directory, "large.json") })
      expect(result.metadata.truncated).toBe(true)
      expect(result.output).toContain("Output capped at")
      expect(result.output).toContain("Use offset=")
    }),
  )

  it.instance("extends an unqualified read past the byte cap instead of returning a pointer", () =>
    Effect.gen(function* () {
      const test = yield* TestInstance
      // 700 lines of ~94 bytes: over the 50 KB byte cap, under the 100 KB ceiling.
      const content = Array.from({ length: 700 }, (_, i) => `${i} ${"x".repeat(90)}`).join("\n")
      const filepath = path.join(test.directory, "capped.txt")
      yield* put(filepath, content)

      const result = yield* run({ filePath: filepath })
      expect(result.metadata.truncated).toBe(false)
      expect(result.output).not.toContain("Output capped at")
      expect(result.output).not.toContain("Use offset=")
      expect(result.output).toContain("End of file")
      expect(result.output).toContain("699 ")
    }),
  )

  it.instance("keeps the byte cap when an explicit limit was asked for", () =>
    Effect.gen(function* () {
      const test = yield* TestInstance
      const content = Array.from({ length: 700 }, (_, i) => `${i} ${"x".repeat(90)}`).join("\n")
      const filepath = path.join(test.directory, "bounded.txt")
      yield* put(filepath, content)

      const result = yield* run({ filePath: filepath, limit: 100 })
      expect(result.metadata.truncated).toBe(true)
      expect(result.output).toContain("Showing lines 1-100 of 700")
      expect(result.output).toContain("Use offset=101")
    }),
  )

  it.instance("stops streaming after the byte cap", () =>
    Effect.gen(function* () {
      const test = yield* TestInstance
      const filepath = path.join(test.directory, "huge.txt")
      const content = `${"x".repeat(80)}\n`.repeat(50_000)
      yield* put(filepath, content)

      const fs = yield* AppFileSystem.Service
      const counter = { bytes: 0 }
      const result = yield* run({ filePath: filepath }).pipe(
        Effect.provideService(
          AppFileSystem.Service,
          AppFileSystem.Service.of({
            ...fs,
            stream: (file, options) =>
              fs.stream(file, options).pipe(
                Stream.tap((chunk) =>
                  Effect.sync(() => {
                    counter.bytes += chunk.length
                  }),
                ),
              ),
          }),
        ),
      )

      expect(result.metadata.truncated).toBe(true)
      expect(result.output).toContain("Output capped at")
      expect(counter.bytes).toBeLessThan(Buffer.byteLength(content, "utf-8") / 2)
    }),
  )

  it.instance("truncates by line count when limit is specified", () =>
    Effect.gen(function* () {
      const test = yield* TestInstance
      const lines = Array.from({ length: 100 }, (_, i) => `line${i}`).join("\n")
      yield* put(path.join(test.directory, "many-lines.txt"), lines)

      const result = yield* run({ filePath: path.join(test.directory, "many-lines.txt"), limit: 10 })
      expect(result.metadata.truncated).toBe(true)
      expect(result.output).toContain("Showing lines 1-10 of 100")
      expect(result.output).toContain("Use offset=11")
      expect(result.output).toContain("line0")
      expect(result.output).toContain("line9")
      expect(result.output).not.toContain("line10")
    }),
  )

  it.instance("bounds a long file by default and points to offset and grep", () =>
    Effect.gen(function* () {
      const test = yield* TestInstance
      const lines = Array.from({ length: 2500 }, (_, i) => `line${i}`).join("\n")
      yield* put(path.join(test.directory, "long.txt"), lines)

      const result = yield* run({ filePath: path.join(test.directory, "long.txt") })
      expect(result.metadata.truncated).toBe(true)
      expect(result.output).toContain("Showing lines 1-2000 of 2500")
      expect(result.output).toContain("Use offset=2001 to continue")
      expect(result.output).toContain("grep for the exact symbol")
      expect(result.output).not.toContain("line2500")
    }),
  )

  it.instance("does not truncate small file", () =>
    Effect.gen(function* () {
      const test = yield* TestInstance
      yield* put(path.join(test.directory, "small.txt"), "hello world")

      const result = yield* run({ filePath: path.join(test.directory, "small.txt") })
      expect(result.metadata.truncated).toBe(false)
      expect(result.output).toContain("End of file")
    }),
  )

  it.live("respects offset parameter", () =>
    Effect.gen(function* () {
      const dir = yield* tmpdirScoped()
      const lines = Array.from({ length: 20 }, (_, i) => `line${i + 1}`).join("\n")
      yield* put(path.join(dir, "offset.txt"), lines)

      const result = yield* exec(dir, { filePath: path.join(dir, "offset.txt"), offset: 10, limit: 5 })
      expect(result.output).toContain("10: line10")
      expect(result.output).toContain("14: line14")
      expect(result.output).not.toContain("9: line10")
      expect(result.output).not.toContain("15: line15")
      expect(result.output).toContain("line10")
      expect(result.output).toContain("line14")
      expect(result.output).not.toContain("line0")
      expect(result.output).not.toContain("line15")
    }),
  )

  it.live("throws when offset is beyond end of file", () =>
    Effect.gen(function* () {
      const dir = yield* tmpdirScoped()
      const lines = Array.from({ length: 3 }, (_, i) => `line${i + 1}`).join("\n")
      yield* put(path.join(dir, "short.txt"), lines)

      const err = yield* fail(dir, { filePath: path.join(dir, "short.txt"), offset: 4, limit: 5 })
      expect(err.message).toContain("Offset 4 is out of range for this file (3 lines)")
    }),
  )

  it.live("allows reading empty file at default offset", () =>
    Effect.gen(function* () {
      const dir = yield* tmpdirScoped()
      yield* put(path.join(dir, "empty.txt"), "")

      const result = yield* exec(dir, { filePath: path.join(dir, "empty.txt") })
      expect(result.metadata.truncated).toBe(false)
      expect(result.output).toContain("End of file - total 0 lines")
    }),
  )

  it.live("throws when offset > 1 for empty file", () =>
    Effect.gen(function* () {
      const dir = yield* tmpdirScoped()
      yield* put(path.join(dir, "empty.txt"), "")

      const err = yield* fail(dir, { filePath: path.join(dir, "empty.txt"), offset: 2 })
      expect(err.message).toContain("Offset 2 is out of range for this file (0 lines)")
    }),
  )

  it.live("does not mark final directory page as truncated", () =>
    Effect.gen(function* () {
      const dir = yield* tmpdirScoped()
      yield* Effect.forEach(
        Array.from({ length: 10 }, (_, i) => i),
        (i) => put(path.join(dir, "dir", `file-${i + 1}.txt`), `line${i}`),
        {
          concurrency: "unbounded",
        },
      )

      const result = yield* exec(dir, { filePath: path.join(dir, "dir"), offset: 6, limit: 5 })
      expect(result.metadata.truncated).toBe(false)
      expect(result.output).not.toContain("Showing 5 of 10 entries")
    }),
  )

  it.live("truncates long lines", () =>
    Effect.gen(function* () {
      const dir = yield* tmpdirScoped()
      yield* put(path.join(dir, "long-line.txt"), "x".repeat(3000))

      const result = yield* exec(dir, { filePath: path.join(dir, "long-line.txt") })
      expect(result.output).toContain("(line truncated to 2000 chars)")
      expect(result.output.length).toBeLessThan(3000)
    }),
  )

  it.live("image files set truncated to false", () =>
    Effect.gen(function* () {
      const dir = yield* tmpdirScoped()
      const png = Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==",
        "base64",
      )
      yield* put(path.join(dir, "image.png"), png)

      const result = yield* exec(dir, { filePath: path.join(dir, "image.png") })
      expect(result.metadata.truncated).toBe(false)
      expect(result.attachments).toBeDefined()
      expect(result.attachments?.length).toBe(1)
      expect(result.attachments?.[0]).not.toHaveProperty("id")
      expect(result.attachments?.[0]).not.toHaveProperty("sessionID")
      expect(result.attachments?.[0]).not.toHaveProperty("messageID")
    }),
  )

  it.live("detects attachment media from file contents", () =>
    Effect.gen(function* () {
      const dir = yield* tmpdirScoped()
      const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01])
      yield* put(path.join(dir, "image.bin"), jpeg)

      const result = yield* exec(dir, { filePath: path.join(dir, "image.bin") })
      expect(result.output).toBe("Image read successfully")
      expect(result.attachments?.[0].mime).toBe("image/jpeg")
      expect(result.attachments?.[0].url.startsWith("data:image/jpeg;base64,")).toBe(true)
    }),
  )

  it.live("large image files are properly attached without error", () =>
    Effect.gen(function* () {
      const result = yield* exec(FIXTURES_DIR, { filePath: path.join(FIXTURES_DIR, "large-image.png") })
      expect(result.metadata.truncated).toBe(false)
      expect(result.attachments).toBeDefined()
      expect(result.attachments?.length).toBe(1)
      expect(result.attachments?.[0].type).toBe("file")
      expect(result.attachments?.[0]).not.toHaveProperty("id")
      expect(result.attachments?.[0]).not.toHaveProperty("sessionID")
      expect(result.attachments?.[0]).not.toHaveProperty("messageID")
    }),
  )

  it.live(".fbs files (FlatBuffers schema) are read as text, not images", () =>
    Effect.gen(function* () {
      const dir = yield* tmpdirScoped()
      const fbs = `namespace MyGame;

table Monster {
  pos:Vec3;
  name:string;
  inventory:[ubyte];
}

root_type Monster;`
      yield* put(path.join(dir, "schema.fbs"), fbs)

      const result = yield* exec(dir, { filePath: path.join(dir, "schema.fbs") })
      expect(result.attachments).toBeUndefined()
      expect(result.output).toContain("namespace MyGame")
      expect(result.output).toContain("table Monster")
    }),
  )

  it.live("falls through unsupported image mime types to text", () =>
    Effect.gen(function* () {
      const dir = yield* tmpdirScoped()
      const cases = [
        ["image.bmp", "BM text content"],
        ["photo.tiff", "II text content"],
        ["photo.avif", "avif text content"],
      ] as const

      for (const item of cases) {
        yield* put(path.join(dir, item[0]), item[1])
        const result = yield* exec(dir, { filePath: path.join(dir, item[0]) })
        expect(result.attachments).toBeUndefined()
        expect(result.output).toContain(item[1])
      }
    }),
  )
})

describe("tool.read loaded instructions", () => {
  it.live("loads AGENTS.md from parent directory and includes in metadata", () =>
    Effect.gen(function* () {
      const dir = yield* tmpdirScoped()
      yield* put(path.join(dir, "subdir", "AGENTS.md"), "# Test Instructions\nDo something special.")
      yield* put(path.join(dir, "subdir", "nested", "test.txt"), "test content")

      const result = yield* exec(dir, { filePath: path.join(dir, "subdir", "nested", "test.txt") })
      expect(result.output).toContain("test content")
      expect(result.output).toContain("system-reminder")
      expect(result.output).toContain("Test Instructions")
      expect(result.metadata.loaded).toBeDefined()
      expect(result.metadata.loaded).toContain(path.join(dir, "subdir", "AGENTS.md"))
    }),
  )
})

describe("tool.read binary detection", () => {
  it.live("rejects text extension files with null bytes", () =>
    Effect.gen(function* () {
      const dir = yield* tmpdirScoped()
      const bytes = Buffer.from([0x68, 0x65, 0x6c, 0x6c, 0x6f, 0x00, 0x77, 0x6f, 0x72, 0x6c, 0x64])
      yield* put(path.join(dir, "null-byte.txt"), bytes)

      const err = yield* fail(dir, { filePath: path.join(dir, "null-byte.txt") })
      expect(err.message).toContain("Cannot read binary file")
    }),
  )

  it.live("rejects known binary extensions", () =>
    Effect.gen(function* () {
      const dir = yield* tmpdirScoped()
      yield* put(path.join(dir, "module.wasm"), "not really wasm")

      const err = yield* fail(dir, { filePath: path.join(dir, "module.wasm") })
      expect(err.message).toContain("Cannot read binary file")
    }),
  )
})
describe("tool.read documents", () => {
  it.instance("reads DOCX text and returns embedded image artifacts", () =>
    Effect.gen(function* () {
      const test = yield* TestInstance
      const filepath = path.join(test.directory, "sample.docx")
      yield* Effect.promise(() => nodeFs.copyFile(path.join(FIXTURES_DIR, "sample-document.docx"), filepath))
      const previous = process.env.OPENCODE_ARTIFACT_ROOT
      process.env.OPENCODE_ARTIFACT_ROOT = path.join(test.directory, "artifacts")
      try {
        const result = yield* run({ filePath: filepath })
        expect(result.output).toContain("Hello DOCX")
        expect(result.output).not.toContain("Cannot read binary")
        expect(result.attachments).toHaveLength(1)
        expect(result.attachments?.[0]).toMatchObject({ mime: "image/png", filename: "image1.png" })
        expect(result.attachments?.[0]?.url).toMatch(/^artifact:\/\/sha256\//)
      } finally {
        if (previous === undefined) delete process.env.OPENCODE_ARTIFACT_ROOT; else process.env.OPENCODE_ARTIFACT_ROOT = previous
      }
    }),
  )
  it.instance("reads PDF text without attaching unsupported PDF media", () =>
    Effect.gen(function* () {
      const test = yield* TestInstance
      const filepath = path.join(test.directory, "sample.pdf")
      yield* Effect.promise(() => nodeFs.copyFile(path.join(FIXTURES_DIR, "sample-document.pdf"), filepath))
      const previous = process.env.OPENCODE_ARTIFACT_ROOT
      process.env.OPENCODE_ARTIFACT_ROOT = path.join(test.directory, "artifacts-pdf")
      try {
        const result = yield* run({ filePath: filepath })
        expect(result.output).toContain("## Page 1")
        expect(result.output).toContain("Quarterly Inventory Report")
        expect(result.attachments?.some((item) => item.mime === "application/pdf")).toBe(false)
        const supported = yield* run({ filePath: filepath }, {
          ...ctx,
          extra: { model: { api: { npm: "@ai-sdk/anthropic" }, capabilities: { input: { pdf: true } } } },
        } as any)
        expect(supported.attachments?.some((item) => item.mime === "application/pdf" && item.url.startsWith("artifact://"))).toBe(true)
      } finally {
        if (previous === undefined) delete process.env.OPENCODE_ARTIFACT_ROOT; else process.env.OPENCODE_ARTIFACT_ROOT = previous
      }
    }),
  )
  it.instance("reads video metadata and returns keyframe attachments", () =>
    Effect.gen(function* () {
      if (spawnSync("ffprobe", ["-version"], { stdio: "ignore" }).status !== 0) return
      const test = yield* TestInstance
      const filepath = path.join(test.directory, "sample.mp4")
      yield* Effect.promise(() => nodeFs.copyFile(path.join(FIXTURES_DIR, "sample-video.mp4"), filepath))
      const previous = process.env.OPENCODE_ARTIFACT_ROOT
      process.env.OPENCODE_ARTIFACT_ROOT = path.join(test.directory, "artifacts-video")
      try {
        const result = yield* run({ filePath: filepath }, {
          ...ctx,
          extra: { model: { api: { npm: "@ai-sdk/openai" }, capabilities: { input: { audio: true } } } },
        } as any)
        expect(result.output).toContain("# Video: sample.mp4")
        expect(result.output).toContain("Visual timeline")
        expect(result.attachments?.some((item) => item.mime.startsWith("image/"))).toBe(true)
        expect(result.attachments?.some((item) => item.mime === "audio/wav")).toBe(true)
      } finally {
        if (previous === undefined) delete process.env.OPENCODE_ARTIFACT_ROOT; else process.env.OPENCODE_ARTIFACT_ROOT = previous
      }
    }),
  )
  it.instance("reads TypeScript instead of routing video/mp2t to ffprobe", () =>
    Effect.gen(function* () {
      const test = yield* TestInstance
      const filepath = path.join(test.directory, "main.ts")
      yield* put(filepath, "export const inventory = 12")
      const result = yield* run({ filePath: filepath })
      expect(result.output).toContain("export const inventory = 12")
      expect(result.output).not.toContain("# Video")
    }),
  )
})

describe("tool.read content dedup", () => {
  const body = (count: number) => Array.from({ length: count }, (_, i) => `line ${i + 1}`).join("\n")

  it.instance("answers a re-read of identical content under a different key with a stub", () =>
    Effect.gen(function* () {
      const test = yield* TestInstance
      const filepath = path.join(test.directory, "same.txt")
      yield* put(filepath, body(40))

      const first = yield* run({ filePath: filepath })
      expect(first.output).toContain("line 40")

      // Same bytes, different ledger key: the lines are pinned by coverage, so the
      // stub names the span the model already holds instead of the identical bytes.
      const second = yield* run({ filePath: filepath, limit: 1000 })
      expect(second.output).toContain("<covered>")
      expect(second.output).not.toContain("line 40")
      expect(second.metadata.unchanged).toBe(true)
    }),
  )

  it.instance("serves the bytes when the same content is asked for again", () =>
    Effect.gen(function* () {
      const test = yield* TestInstance
      const filepath = path.join(test.directory, "again.txt")
      yield* put(filepath, body(40))

      yield* run({ filePath: filepath })
      const withheld = yield* run({ filePath: filepath, limit: 1000 })
      expect(withheld.output).toContain("<covered>")

      // One withhold per digest and per epoch: the next request must succeed.
      const served = yield* run({ filePath: filepath, limit: 1000 })
      expect(served.output).toContain("line 40")
    }),
  )

  it.instance("dedups identical bytes reached through a different path", () =>
    Effect.gen(function* () {
      const test = yield* TestInstance
      const original = path.join(test.directory, "original.txt")
      const copy = path.join(test.directory, "copy.txt")
      yield* put(original, body(40))
      yield* put(copy, body(40))

      expect((yield* run({ filePath: original })).output).toContain("line 40")
      const second = yield* run({ filePath: copy })
      expect(second.output).toContain("<duplicate>")
      expect(second.output).toContain("original.txt")
      expect(second.output).not.toContain("line 40")
    }),
  )

  it.instance("survives a restart and resumes after a compaction", () =>
    Effect.gen(function* () {
      const test = yield* TestInstance
      const filepath = path.join(test.directory, "restart.txt")
      yield* put(filepath, body(40))

      yield* run({ filePath: filepath })
      ReadLedger.unload() // what a process restart does to memory

      const afterRestart = yield* run({ filePath: filepath })
      expect(afterRestart.output).not.toContain("line 40")
      expect(afterRestart.metadata.unchanged).toBe(true)

      ReadLedger.reset(ctx.sessionID) // what compaction does
      expect(ReadLedger.epoch(ctx.sessionID)).toBe(1)

      // The bytes were dropped by compaction: the next read must send them.
      const cache = yield* ToolCacheService
      yield* cache.invalidate()
      const afterCompaction = yield* run({ filePath: filepath })
      expect(afterCompaction.output).toContain("line 40")
    }),
  )
})

describe("tool.read derived notes", () => {
  const body = (count: number) => Array.from({ length: count }, (_, i) => `line ${i + 1}`).join("\n")

  it.instance("answers a window whose bytes were pruned with the conclusion, once", () =>
    Effect.gen(function* () {
      const test = yield* TestInstance
      const filepath = path.join(test.directory, "pruned.txt")
      yield* put(filepath, body(40))
      // Version 0 means "unknown": the note belongs to whatever is on disk.
      ReadLedger.recordDerived(ctx.sessionID, {
        filepath,
        mtime: 0,
        size: 0,
        range: { start: 1, end: 41 },
        note: "le fichier expose deux helpers",
      })

      const noted = yield* run({ filePath: filepath })
      expect(noted.output).toContain("<derived>")
      expect(noted.output).toContain("le fichier expose deux helpers")
      expect(noted.output).not.toContain("line 40")
      expect(noted.metadata.unchanged).toBe(true)

      // One note per read: the next request is served the bytes in full.
      const served = yield* run({ filePath: filepath })
      expect(served.output).toContain("line 40")
    }),
  )
})

describe("tool.read line coverage", () => {
  const body = (count: number) => Array.from({ length: count }, (_, i) => `line ${i + 1}`).join("\n")

  it.instance("sends only the lines a second window does not already hold", () =>
    Effect.gen(function* () {
      const test = yield* TestInstance
      const filepath = path.join(test.directory, "window.txt")
      yield* put(filepath, body(80))

      const first = yield* run({ filePath: filepath, limit: 40 })
      expect(first.output).toContain("40: line 40")

      // Lines 1-40 are held, so this window only owes 41-59 and marks the rest.
      const second = yield* run({ filePath: filepath, offset: 20, limit: 40 })
      expect(second.output).toContain("41: line 41")
      expect(second.output).toContain("59: line 59")
      expect(second.output).not.toContain("25: line 25")
      expect(second.output).toContain("lines 20-40 already in your context")
    }),
  )

  it.instance("answers a window it already holds everywhere with a covered stub", () =>
    Effect.gen(function* () {
      const test = yield* TestInstance
      const filepath = path.join(test.directory, "covered.txt")
      yield* put(filepath, body(80))
      yield* run({ filePath: filepath, limit: 40 })

      const held = yield* run({ filePath: filepath, offset: 10, limit: 15 })
      expect(held.output).toContain("<covered>")
      expect(held.output).toContain("Lines 1-40")
      expect(held.output).not.toContain("line 20")
      expect(held.metadata.unchanged).toBe(true)
    }),
  )

  it.instance("re-sends every line once the file changes", () =>
    Effect.gen(function* () {
      const test = yield* TestInstance
      const filepath = path.join(test.directory, "grown.txt")
      yield* put(filepath, body(40))
      yield* run({ filePath: filepath })

      yield* put(filepath, body(41))
      const after = yield* run({ filePath: filepath, limit: 40 })
      expect(after.output).toContain("1: line 1")
      expect(after.output).not.toContain("<covered>")
      expect(after.output).not.toContain("already in your context")
    }),
  )
})

describe("tool.read produced-content dedup", () => {
  const body = (count: number) => Array.from({ length: count }, (_, i) => `line ${i + 1}`).join("\n")

  producedIt.instance("answers a read of a file that write just produced with a stub", () =>
    Effect.gen(function* () {
      const test = yield* TestInstance
      const filepath = path.join(test.directory, "produced.txt")
      const write = yield* (yield* WriteTool).init()
      yield* write.execute({ filePath: filepath, content: body(40) }, ctx)

      const read = yield* run({ filePath: filepath })
      expect(read.output).toContain("<produced>")
      expect(read.output).not.toContain("line 40")
      expect(read.metadata.unchanged).toBe(true)

      // One withhold per produced version: the request that follows is served.
      const served = yield* run({ filePath: filepath })
      expect(served.output).toContain("line 40")
    }),
  )

  producedIt.instance("serves the bytes when the file changed after the write", () =>
    Effect.gen(function* () {
      const test = yield* TestInstance
      const filepath = path.join(test.directory, "rewritten.txt")
      const write = yield* (yield* WriteTool).init()
      yield* write.execute({ filePath: filepath, content: body(40) }, ctx)

      yield* put(filepath, body(41))
      const read = yield* run({ filePath: filepath })
      expect(read.output).not.toContain("<produced>")
      expect(read.output).toContain("line 41")
    }),
  )

  producedIt.instance("serves the bytes after a compaction epoch", () =>
    Effect.gen(function* () {
      const test = yield* TestInstance
      const filepath = path.join(test.directory, "compacted.txt")
      const write = yield* (yield* WriteTool).init()
      yield* write.execute({ filePath: filepath, content: body(40) }, ctx)

      expect((yield* run({ filePath: filepath })).output).toContain("<produced>")

      ReadLedger.reset(ctx.sessionID)
      const read = yield* run({ filePath: filepath })
      expect(read.output).not.toContain("<produced>")
      expect(read.output).toContain("line 40")
    }),
  )

  producedIt.instance("answers a read of a file that edit just produced with a stub", () =>
    Effect.gen(function* () {
      const test = yield* TestInstance
      const filepath = path.join(test.directory, "edited.txt")
      yield* put(filepath, body(40))
      const edit = yield* (yield* EditTool).init()
      yield* edit.execute({ filePath: filepath, oldString: "line 40", newString: "line 40 changed" }, ctx)

      const read = yield* run({ filePath: filepath })
      expect(read.output).toContain("<produced>")
      expect(read.output).not.toContain("line 40 changed")
    }),
  )

  producedIt.instance("answers a read of a file that apply_patch just produced with a stub", () =>
    Effect.gen(function* () {
      const test = yield* TestInstance
      const patch = yield* (yield* ApplyPatchTool).init()
      yield* patch.execute(
        { patchText: `*** Begin Patch\n*** Add File: patched.txt\n+${body(40).split("\n").join("\n+")}\n*** End Patch` },
        ctx,
      )

      const read = yield* run({ filePath: path.join(test.directory, "patched.txt") })
      expect(read.output).toContain("<produced>")
      expect(read.output).not.toContain("line 40")
    }),
  )
})
