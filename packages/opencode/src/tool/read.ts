import { Effect, Option, Schema, Scope, Stream } from "effect"
import { NonNegativeInt } from "@opencode-ai/core/schema"
import * as path from "path"
import * as Tool from "./tool"
import { AppFileSystem } from "@opencode-ai/core/filesystem"
import { LSP } from "@/lsp/lsp"
import DESCRIPTION from "./read.txt"
import { InstanceState } from "@/effect/instance-state"
import { assertExternalDirectoryEffect } from "./external-directory"
import { Instruction } from "../session/instruction"
import { isPdfAttachment, sniffAttachmentMime } from "@/util/media"
import { Reference } from "@/reference/reference"
import { Service as ToolCacheService, DEFAULT_TTL } from "./cache"
import { ReadLedger } from "./read-ledger"
import { DocumentExtractor } from "@/document/extractor"
import { ArtifactStore } from "@/artifact/store"
import { supportsExtractedAudio, supportsPdfInput } from "@/document/provider-support"
import type { Provider } from "@/provider/provider"

const DEFAULT_READ_LIMIT = 2000
const MAX_LINE_LENGTH = 2000
const MAX_LINE_SUFFIX = `... (line truncated to ${MAX_LINE_LENGTH} chars)`
const MAX_BYTES = 50 * 1024
const MAX_BYTES_LABEL = `${MAX_BYTES / 1024} KB`
// A read that hits the byte cap is a surprise the caller could not anticipate:
// the request said "this file", not "the first 50 KB of it", and no model knows
// a file's bytes-per-line before asking. One extra window is granted so the
// common case lands complete; past this ceiling the offset pointer resumes.
const AUTO_CONTINUE_CEILING = MAX_BYTES * 2
const SAMPLE_BYTES = 4096
const SUPPORTED_IMAGE_MIMES = new Set(["image/jpeg", "image/png", "image/gif", "image/webp"])

class ReadStop extends Schema.TaggedErrorClass<ReadStop>()("ReadStop", {}) {}

// `offset` and `limit` were originally `z.coerce.number()` — the runtime
// coercion was useful when the tool was called from a shell but serves no
// purpose in the LLM tool-call path (the model emits typed JSON). The JSON
// Schema output is identical (`type: "number"`), so the LLM view is
// unchanged; purely CLI-facing uses must now send numbers rather than strings.
export const Parameters = Schema.Struct({
  filePath: Schema.String.annotate({ description: "The absolute path to the file or directory to read" }),
  offset: Schema.optional(NonNegativeInt).annotate({
    description: "The line number to start reading from (1-indexed)",
  }),
  limit: Schema.optional(NonNegativeInt).annotate({
    description: "The maximum number of lines to read (defaults to 2000)",
  }),
})

export const ReadTool = Tool.define(
  "read",
  Effect.gen(function* () {
    const fs = yield* AppFileSystem.Service
    const instruction = yield* Instruction.Service
    const lsp = yield* LSP.Service
    const reference = yield* Reference.Service
    const cache = yield* ToolCacheService
    const scope = yield* Scope.Scope

    const miss = Effect.fn("ReadTool.miss")(function* (filepath: string) {
      const dir = path.dirname(filepath)
      const base = path.basename(filepath)
      const items = yield* fs.readDirectory(dir).pipe(
        Effect.map((items) =>
          items
            .filter(
              (item) =>
                item.toLowerCase().includes(base.toLowerCase()) || base.toLowerCase().includes(item.toLowerCase()),
            )
            .map((item) => path.join(dir, item))
            .slice(0, 3),
        ),
        Effect.catch(() => Effect.succeed([] as string[])),
      )

      if (items.length > 0) {
        return yield* Effect.fail(
          new Error(`File not found: ${filepath}\n\nDid you mean one of these?\n${items.join("\n")}`),
        )
      }

      return yield* Effect.fail(new Error(`File not found: ${filepath}`))
    })

    const list = Effect.fn("ReadTool.list")(function* (filepath: string) {
      const items = yield* fs.readDirectoryEntries(filepath)
      return yield* Effect.forEach(
        items,
        Effect.fnUntraced(function* (item) {
          if (item.type === "directory") return item.name + "/"
          if (item.type !== "symlink") return item.name

          const target = yield* fs.stat(path.join(filepath, item.name)).pipe(Effect.catch(() => Effect.void))
          if (target?.type === "Directory") return item.name + "/"
          return item.name
        }),
        { concurrency: "unbounded" },
      ).pipe(Effect.map((items: string[]) => items.sort((a, b) => a.localeCompare(b))))
    })

    const warm = Effect.fn("ReadTool.warm")(function* (filepath: string) {
      yield* lsp.touchFile(filepath).pipe(Effect.ignore, Effect.forkIn(scope))
    })

    const readSample = Effect.fn("ReadTool.readSample")(function* (
      filepath: string,
      fileSize: number,
      sampleSize: number,
    ) {
      if (fileSize === 0) return new Uint8Array()

      return yield* Effect.scoped(
        Effect.gen(function* () {
          const file = yield* fs.open(filepath, { flag: "r" })
          return Option.getOrElse(yield* file.readAlloc(Math.min(sampleSize, fileSize)), () => new Uint8Array())
        }),
      )
    })

    const lines = Effect.fn("ReadTool.lines")(function* (filepath: string, opts: { limit: number; offset: number }) {
      const start = opts.offset - 1
      const raw: string[] = []
      const flags: { bytes: number; count: number; cut: boolean; more: boolean; done: boolean } = {
        bytes: 0,
        count: 0,
        cut: false,
        more: false,
        done: false,
      }

      // Note: prefer manual TextDecoder over Stream.decodeText — when the source stream
      // ends without flushing, decodeText drops the final unterminated line. We also
      // avoid Stream.runForEachWhile (it currently swallows the final unterminated
      // line of the upstream splitLines pipeline) and use a tagged error to stop the
      // upstream file stream as soon as the byte cap is reached.
      const decoder = new TextDecoder("utf-8")
      yield* fs.stream(filepath).pipe(
        Stream.map((bytes) => decoder.decode(bytes, { stream: true })),
        Stream.splitLines,
        Stream.runForEach((text) =>
          Effect.gen(function* () {
            if (flags.done) return yield* new ReadStop()
            flags.count += 1
            if (flags.count <= start) return

            if (raw.length >= opts.limit) {
              flags.more = true
              return
            }

            const line = text.length > MAX_LINE_LENGTH ? text.substring(0, MAX_LINE_LENGTH) + MAX_LINE_SUFFIX : text
            const size = Buffer.byteLength(line, "utf-8") + (raw.length > 0 ? 1 : 0)
            if (flags.bytes + size <= MAX_BYTES) {
              raw.push(line)
              flags.bytes += size
              return
            }

            flags.cut = true
            flags.more = true
            flags.done = true
            return yield* new ReadStop()
          }),
        ),
        Effect.catchTag("ReadStop", () => Effect.void),
      )

      return { raw, count: flags.count, cut: flags.cut, more: flags.more, offset: opts.offset }
    })

    // The byte cap is the one cut the tool can extend without contradicting the
    // caller: an explicit `limit` is a deliberate window and is left alone, while
    // an unqualified read that got capped only asked for the file. Merging the
    // next window removes a round trip the model has no way to avoid — it cannot
    // know the bytes-per-line of a file before reading it.
    const linesAutomatic = Effect.fn("ReadTool.linesAutomatic")(function* (
      filepath: string,
      opts: { limit: number; offset: number; automatic: boolean },
    ) {
      const first = yield* lines(filepath, { limit: opts.limit, offset: opts.offset })
      if (!opts.automatic || !first.cut) return first

      const raw = [...first.raw]
      const weigh = (items: string[]) => items.reduce((sum, line) => sum + Buffer.byteLength(line, "utf-8") + 1, 0)
      let bytes = weigh(raw)
      let cut: boolean = first.cut
      let more: boolean = first.more
      let count: number = first.count
      while (cut && bytes < AUTO_CONTINUE_CEILING) {
        const part = yield* lines(filepath, { limit: opts.limit, offset: first.offset + raw.length })
        if (part.raw.length === 0) {
          cut = false
          more = false
          break
        }
        raw.push(...part.raw)
        bytes += weigh(part.raw)
        count = part.count
        cut = part.cut
        more = part.more
      }

      return { raw, count, cut, more, offset: first.offset }
    })

    const isBinaryFile = (filepath: string, bytes: Uint8Array) => {
      const ext = path.extname(filepath).toLowerCase()
      switch (ext) {
        case ".zip":
        case ".tar":
        case ".gz":
        case ".exe":
        case ".dll":
        case ".so":
        case ".class":
        case ".jar":
        case ".war":
        case ".7z":
        case ".doc":
        case ".docx":
        case ".xls":
        case ".xlsx":
        case ".ppt":
        case ".pptx":
        case ".odt":
        case ".ods":
        case ".odp":
        case ".bin":
        case ".dat":
        case ".obj":
        case ".o":
        case ".a":
        case ".lib":
        case ".wasm":
        case ".pyc":
        case ".pyo":
          return true
      }

      if (bytes.length === 0) return false

      let nonPrintableCount = 0
      for (let i = 0; i < bytes.length; i++) {
        if (bytes[i] === 0) return true
        if (bytes[i] < 9 || (bytes[i] > 13 && bytes[i] < 32)) {
          nonPrintableCount++
        }
      }

      return nonPrintableCount / bytes.length > 0.3
    }

    const run = Effect.fn("ReadTool.execute")(function* (
      params: Schema.Schema.Type<typeof Parameters>,
      ctx: Tool.Context,
    ) {
      const instance = yield* InstanceState.context
      let filepath = params.filePath
      if (!path.isAbsolute(filepath)) {
        filepath = path.resolve(instance.directory, filepath)
      }
      if (process.platform === "win32") {
        filepath = AppFileSystem.normalizePath(filepath)
      }
      yield* reference.ensure(filepath)
      const title = path.relative(instance.worktree, filepath)

      const stat = yield* fs.stat(filepath).pipe(
        Effect.catchIf(
          (err) => "reason" in err && err.reason._tag === "NotFound",
          () => Effect.succeed(undefined),
        ),
      )

      yield* assertExternalDirectoryEffect(ctx, filepath, {
        bypass: Boolean(ctx.extra?.["bypassCwdCheck"]) || (yield* reference.contains(filepath)),
        kind: stat?.type === "Directory" ? "directory" : "file",
      })

      yield* ctx.ask({
        permission: "read",
        patterns: [path.relative(instance.worktree, filepath)],
        always: ["*"],
        metadata: {},
      })

      if (!stat) return yield* miss(filepath)

      if (stat.type === "Directory") {
        const items = yield* list(filepath)
        const limit = params.limit ?? DEFAULT_READ_LIMIT
        const offset = params.offset || 1
        const start = offset - 1
        const sliced = items.slice(start, start + limit)
        const truncated = start + sliced.length < items.length

        return {
          title,
          output: [
            `<path>${filepath}</path>`,
            `<type>directory</type>`,
            `<entries>`,
            sliced.join("\n"),
            truncated
              ? `\n(Showing ${sliced.length} of ${items.length} entries. Use 'offset' parameter to read beyond entry ${offset + sliced.length})`
              : `\n(${items.length} entries)`,
            `</entries>`,
          ].join("\n"),
          metadata: {
            preview: sliced.slice(0, 20).join("\n"),
            truncated,
            loaded: [] as string[],
          },
        }
      }

      const loaded = yield* instruction.resolve(ctx.messages, filepath, ctx.messageID)
      const sample = yield* readSample(filepath, Number(stat.size), SAMPLE_BYTES)

      const mime = sniffAttachmentMime(sample, AppFileSystem.mimeType(filepath))
      const isImage = SUPPORTED_IMAGE_MIMES.has(mime)

      const documentKind = DocumentExtractor.kind(filepath, mime)
      if (documentKind === "docx" || documentKind === "pdf" || documentKind === "video") {
        if (Number(stat.size) > DocumentExtractor.maxInputBytes(documentKind)) {
          return yield* Effect.fail(new Error(`${documentKind.toUpperCase()} source size exceeds safety limit`))
        }
        const bytes = yield* fs.readFile(filepath)
        const extraction = yield* Effect.promise(() => DocumentExtractor.extractBytes(bytes, { filename: path.basename(filepath), mime }))
        const markdown = Buffer.from(extraction.text, "utf8")
        const textArtifact = yield* Effect.promise(() => ArtifactStore.put(markdown, { mime: "text/markdown", filename: `${path.basename(filepath)}.md` }))
        const extractionModel = ctx.extra?.model as Provider.Model | undefined
        const includeAudio = supportsExtractedAudio(extractionModel)
        const includePdf = supportsPdfInput(extractionModel)
        const cut = markdown.byteLength > MAX_BYTES
        const rendered = cut ? extraction.text.slice(0, MAX_BYTES) : extraction.text
        const output = [
          `<path>${filepath}</path>`,
          `<type>document kind="${extraction.kind}" mime="${mime}" />`,
          `<content>\n${rendered}\n</content>`,
          cut ? `<continuation full_text_path="${textArtifact.blobPath}" artifact="${textArtifact.url}" />` : "",
          extraction.assets.length ? `<assets>\n${extraction.assets.map((asset) => `${asset.sourceLocator} -> ${asset.url}`).join("\n")}\n</assets>` : "",
        ].filter(Boolean).join("\n")
        return {
          title,
          output,
          metadata: {
            preview: extraction.text.slice(0, 500),
            truncated: cut,
            loaded: loaded.map((item) => item.filepath),
            document: extraction.metadata,
            sourceArtifact: extraction.source.url,
            textArtifact: textArtifact.url,
            textArtifactPath: textArtifact.blobPath,
          },
          attachments: [
            ...extraction.assets.filter((asset) => asset.mime.startsWith("image/") || (includeAudio && asset.mime.startsWith("audio/"))).map((asset) => ({
              type: "file" as const, mime: asset.mime, filename: asset.filename, url: asset.url,
            })),
            ...(extraction.kind === "pdf" && includePdf && extraction.source.size <= 10 * 1024 * 1024
              ? [{ type: "file" as const, mime: "application/pdf", filename: path.basename(filepath), url: extraction.source.url }]
              : []),
          ],
        }
      }

      if (isImage || isPdfAttachment(mime)) {
        const bytes = yield* fs.readFile(filepath)
        const msg = isPdfAttachment(mime) ? "PDF read successfully" : "Image read successfully"
        return {
          title,
          output: msg,
          metadata: {
            preview: msg,
            truncated: false,
            loaded: loaded.map((item) => item.filepath),
          },
          attachments: [
            {
              type: "file" as const,
              mime,
              url: `data:${mime};base64,${Buffer.from(bytes).toString("base64")}`,
            },
          ],
        }
      }

      if (isBinaryFile(filepath, sample)) {
        return yield* Effect.fail(new Error(`Cannot read binary file: ${filepath}`))
      }

      const offset = params.offset || 1
      const limit = params.limit ?? DEFAULT_READ_LIMIT

      // Session read ledger (D4): never re-send bytes the model already holds.
      const ledgerKey = ReadLedger.key(filepath, offset, limit)
      const mtime = stat.mtime.pipe(
        Option.map((date) => date.getTime()),
        Option.getOrElse(() => 0),
      )
      const size = Number(stat.size)
      const seen = ReadLedger.get(ctx.sessionID, ledgerKey)
      const reminder = loaded.length > 0 ? `\n\n<system-reminder>\n${loaded.map((item) => item.content).join("\n\n")}\n</system-reminder>` : ""
      const unchanged = (entry: ReadLedger.Seen) => {
        ReadLedger.noteWithheld(ctx.sessionID)
        return {
          title,
          output: ReadLedger.stub(filepath, entry) + reminder,
          metadata: {
            preview: `unchanged since last read (${entry.range})`,
            truncated: false,
            loaded: loaded.map((item) => item.filepath),
            unchanged: true,
          },
        }
      }

      // Identical bytes reached through a different key — another path to this
      // file, or a different limit rendering the same lines — are already in
      // context and must not be re-sent under the new name either.
      const duplicate = (where: ReadLedger.Duplicate) => {
        ReadLedger.noteWithheld(ctx.sessionID)
        return {
          title,
          output: ReadLedger.duplicateStub(filepath, where) + reminder,
          metadata: {
            preview: `identical to content already sent (${where.range} of ${where.filepath})`,
            truncated: false,
            loaded: loaded.map((item) => item.filepath),
            unchanged: true,
          },
        }
      }

      // The model itself produced this file earlier in the session with write,
      // edit or apply_patch, so its bytes already reached the context as the
      // tool-call arguments. Withheld at most once per produced version and per
      // epoch, so the request following a withhold is served the bytes in full.
      const selfProduced = (entry: ReadLedger.Produced) => {
        ReadLedger.noteWithheld(ctx.sessionID)
        return {
          title,
          output: ReadLedger.producedStub(filepath, entry) + reminder,
          metadata: {
            preview: `unchanged since produced by ${entry.by}`,
            truncated: false,
            loaded: loaded.map((item) => item.filepath),
            unchanged: true,
          },
        }
      }

      // Unchanged mtime+size is proof: answer without touching the disk.
      if (seen && ReadLedger.provenUnchanged(seen, mtime, size)) return unchanged(seen)

      const produced = ReadLedger.takeProduced(ctx.sessionID, filepath, mtime, size)
      if (produced) return selfProduced(produced)

      const cacheKey = `read:${filepath}:${offset}:${limit}`
      const cached = yield* cache.get(cacheKey)
      if (cached) return cached.data as Tool.ExecuteResult

      // An unqualified read extends past the byte cap once; an explicit offset or
      // limit is a deliberate window and keeps the previous behaviour exactly.
      const file = yield* linesAutomatic(filepath, {
        limit,
        offset,
        automatic: params.limit === undefined && params.offset === undefined,
      })
      if (file.count < file.offset && !(file.count === 0 && file.offset === 1)) {
        return yield* Effect.fail(
          new Error(`Offset ${file.offset} is out of range for this file (${file.count} lines)`),
        )
      }

      // Line coverage: the model keeps what it has been shown, so a read that
      // overlaps an earlier one only owes it the lines it does not hold. Coverage
      // is tied to (mtime, size) — a changed file is served in full, never stubbed.
      // The stubs below keep their precedence: an exact re-read and an identical
      // rendering are stronger claims than "these lines are covered", and both are
      // decided before this one.
      const window = { start: file.offset, end: file.offset + file.raw.length }
      const held = ReadLedger.heldLines(ctx.sessionID, filepath, mtime, size, window)

      const rows: string[] = []
      if (held.ranges.length > 0) {
        // Walk the window once: send the spans the model does not hold, and mark
        // each span it does, so the numbering stays exactly the file's own.
        const spans = [
          ...held.missing.map((span) => ({ span, send: true })),
          ...held.ranges
            .map((span) => ({ start: Math.max(span.start, window.start), end: Math.min(span.end, window.end) }))
            .filter((span) => span.end > span.start)
            .map((span) => ({ span, send: false })),
        ].toSorted((a, b) => a.span.start - b.span.start)
        for (const { span, send } of spans) {
          if (!send) {
            rows.push(ReadLedger.elision(span))
            continue
          }
          for (let line = span.start; line < span.end; line++) rows.push(`${line}: ${file.raw[line - file.offset] ?? ""}`)
        }
      } else rows.push(...file.raw.map((line, i) => `${i + file.offset}: ${line}`))

      let output = [`<path>${filepath}</path>`, `<type>file</type>`, "<content>\n"].join("\n")
      output += rows.join("\n")

      const last = file.offset + file.raw.length - 1
      const next = last + 1
      const truncated = file.more || file.cut
      // A bounded read is only useful if it says how to continue: the pointer hands
      // back the next window and offers grep first, because walking a long file
      // sequentially is the expensive way to reach a single symbol.
      const pointer = `Use offset=${next} to continue, or grep for the exact symbol instead of reading sequentially`
      if (file.cut) {
        output += `\n\n(Output capped at ${MAX_BYTES_LABEL}. Showing lines ${file.offset}-${last}. ${pointer}.)`
      } else if (file.more) {
        output += `\n\n(Showing lines ${file.offset}-${last} of ${file.count}. ${pointer}.)`
      } else {
        output += `\n\n(End of file - total ${file.count} lines)`
      }
      output += "\n</content>"

      // Digest the rendered content: the <path> line is excluded so the same
      // bytes reached under another spelling of the path dedup too, and the
      // instruction reminder is appended later so it can never affect this.
      const contentDigest = ReadLedger.digest(output.slice(output.indexOf("<content>")))
      const range = `lines ${file.offset}-${last} of ${file.count}`

      // The file was touched but its bytes are identical: still nothing to re-send.
      if (seen && seen.digest === contentDigest) {
        const refreshed = { digest: contentDigest, mtime, size, range }
        ReadLedger.put(ctx.sessionID, ledgerKey, refreshed)
        return unchanged(refreshed)
      }

      // Already sent once in this epoch under another key: withhold the bytes,
      // at most once per digest, so a request for them again always succeeds.
      // A file whose one saving was already used is served in full: no index may
      // withhold it again, or the model could never get the bytes back.
      const elsewhere = held.stubbed ? undefined : ReadLedger.duplicateOf(ctx.sessionID, contentDigest)
      if (elsewhere) return duplicate(elsewhere)

      // The bytes of an earlier read of this window were pruned out of the
      // context; what the model concluded then is still known, so that is what it
      // gets — once, and labelled as a note so it is never mistaken for the text.
      const notes = ReadLedger.derivedFor(ctx.sessionID, filepath, mtime, size, window)
      if (window.end > window.start && notes.length > 0) {
        ReadLedger.noteWithheld(ctx.sessionID)
        ReadLedger.consumeDerived(ctx.sessionID, filepath)
        return {
          title,
          output: ReadLedger.derivedStub(filepath, notes, file.count) + reminder,
          metadata: {
            preview: "bytes were pruned; a note from an earlier read answers this window",
            truncated: false,
            loaded: loaded.map((item) => item.filepath),
            unchanged: true,
          },
        }
      }

      // Every line of this window is already in context under another window: only
      // the anchor moved, so the model gets the span it holds, not the bytes.
      if (window.end > window.start && held.missing.length === 0 && held.ranges.length > 0) {
        ReadLedger.noteWithheld(ctx.sessionID)
        ReadLedger.markCoveredStub(ctx.sessionID, filepath, mtime, size)
        return {
          title,
          output: ReadLedger.coveredStub(filepath, held.ranges, file.count) + reminder,
          metadata: {
            preview: `lines ${ReadLedger.renderCoverage(held.ranges)} already in context`,
            truncated: false,
            loaded: loaded.map((item) => item.filepath),
            unchanged: true,
          },
        }
      }

      ReadLedger.recordCoverage(ctx.sessionID, filepath, mtime, size, window)
      ReadLedger.put(ctx.sessionID, ledgerKey, { digest: contentDigest, mtime, size, range })
      ReadLedger.putContent(ctx.sessionID, contentDigest, { filepath, range })
      // One saving per file version: when lines of this window were withheld, the
      // next request for the file is served in full.
      if (held.ranges.length > 0) ReadLedger.markCoveredStub(ctx.sessionID, filepath, mtime, size)
      // The three writers above share one throttle window, so only the first would
      // reach the snapshot: flush the batch or a restart resumes a partial read.
      ReadLedger.flush(ctx.sessionID)

      yield* warm(filepath)

      output += reminder

      const result = {
        title,
        output,
        metadata: {
          preview: file.raw.slice(0, 20).join("\n"),
          truncated,
          loaded: loaded.map((item) => item.filepath),
          // The version travels with the part: pruning turns this read into a note
          // that is only reusable on the same bytes.
          mtime,
          size,
        },
      }
      yield* cache.set(cacheKey, result, DEFAULT_TTL.read)
      return result
    })

    return {
      description: DESCRIPTION,
      parameters: Parameters,
      execute: (params: Schema.Schema.Type<typeof Parameters>, ctx: Tool.Context) =>
        run(params, ctx).pipe(Effect.orDie),
    }
  }),
)
