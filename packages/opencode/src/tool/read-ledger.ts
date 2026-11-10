/**
 * Per-session ledger of what the model has already been shown by `read`.
 *
 * Measured problem (see AUDIT-opencodev2.md, D4): of 15 816 `read` calls,
 * 11 153 (71 %) were re-reads of a (session, file) pair already read, pushing
 * 91.2 MB of file bytes back into contexts that already contained them.
 * `dashboard_page.dart` alone was re-read 793 times for 5.5 MB of pure waste.
 *
 * The existing tool cache (tool/cache.ts) saves the *disk read* but still
 * returns the full payload, so it saves no tokens at all — and tokens are the
 * entire cost. This ledger closes that gap: when a re-read would produce bytes
 * the model has already received in this session, it returns a short stub
 * instead of the file.
 *
 * Correctness comes first: the stub is emitted only when the content is proven
 * identical, either because `(mtime, size)` are unchanged since the last read,
 * or because the freshly rendered output digests to the same value. Any real
 * change — including a change that preserves size — produces the full output.
 *
 * Three dedup axes:
 *
 *  1. KEY — the same `(filepath, offset, limit)` was already sent. Answered
 *     from the ledger without touching the disk when `(mtime, size)` still
 *     prove the bytes identical, and from the digest of the fresh rendering
 *     otherwise.
 *  2. CONTENT — the rendering digests to bytes already sent under a *different*
 *     key: another path to the same file, or a different limit that renders the
 *     same lines. See `duplicateOf`: at most one withheld copy per digest and
 *     per epoch, so the model always obtains the bytes on the next request and
 *     no withhold loop can form.
 *  3. PRODUCED — the file was written earlier in this session by `write`, `edit`
 *     or `apply_patch`, so its bytes already reached the context as the arguments
 *     the model sent. See `recordProduced`/`takeProduced`: the read is answered
 *     by a stub while `(mtime, size)` still prove the file unchanged, withheld at
 *     most once per produced version and per epoch.
 *
 * Cache safety is why a withheld copy is a *written artifact* and never a
 * rewrite: the stub becomes the tool result once, joins the immutable prefix of
 * the conversation, and is never re-rendered. A transform that rewrote earlier
 * messages would invalidate the provider's cached prefix and re-bill it.
 *
 * State is a module-level session-keyed map for the same reason as
 * tool/repetition.ts: the saving must apply on every read path with no layer
 * wiring to forget. It is snapshotted to the state directory so a restart
 * resumes the saving instead of re-sending bytes the model still holds — the
 * snapshot preserves a saving, it is not what makes the dedup correct.
 *
 * Epoch: a compaction can drop earlier `read` output from the context, so the
 * ledger forgets every entry and increments its epoch (session/compaction.ts
 * calls `reset`). That clear is persisted, so a restart can never resurrect a
 * stub pointing at bytes a compaction removed.
 */
import { Effect, Option, Schema } from "effect"
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs"
import path from "node:path"
import { AppFileSystem } from "@opencode-ai/core/filesystem"
import { Global } from "@opencode-ai/core/global"

/** Sessions retained before the oldest ledger is evicted. */
export const MAX_SESSIONS = 64

/** Distinct read keys retained per session. */
export const MAX_ENTRIES = 512

/** Distinct content fingerprints retained per session (the cross-key index). */
export const MAX_CONTENT = 512

/** Distinct files the model produced itself retained per session. */
export const MAX_PRODUCED = 512

/** Distinct files with recorded line coverage retained per session. */
export const MAX_COVERAGE = 256

/** Distinct derived notes retained per session. */
export const MAX_DERIVED = 64

/** Longest note kept from the assistant's own words. */
export const MAX_NOTE_CHARS = 2_000

/**
 * Shortest interval between two snapshots of one session. A crash inside the
 * window loses at most the entries written since the last snapshot — a lost
 * saving, never a wrong answer. `reset` and `flush` always write.
 */
export const FLUSH_MS = 250

/** Snapshot format version; an unrecognised version loads as an empty ledger. */
const VERSION = 1

export type Seen = {
  digest: string
  mtime: number
  size: number
  /** Human-readable range description reused in the stub, e.g. "lines 303-352 of 1200". */
  range: string
}

/** Where an identical rendering was first sent in a session. */
export type Duplicate = {
  filepath: string
  range: string
}

/** A file the model produced itself this session with write, edit or apply_patch. */
export type Produced = {
  /** Digest of the content the model wrote, for identity and diagnostics. */
  digest: string
  mtime: number
  size: number
  /** The tool that produced the file: "write", "edit" or "apply_patch". */
  by: string
  /** Set once a withhold was decided, so the same version is served next time. */
  withheld: boolean
}

type Tracked = Duplicate & {
  /** Set once a withhold was decided, so the same bytes are served next time. */
  withheld: boolean
}

/**
 * A span of lines the model has already been shown for one file version.
 * 1-based and half-open (`end` excluded), the convention `session/context-ledger`
 * already uses: `read` with `offset=10, limit=5` covers `{ start: 10, end: 15 }`.
 */
export type Coverage = { start: number; end: number }

/** Lines already shown for one file, tied to the version they were shown from. */
type Covered = {
  mtime: number
  size: number
  ranges: Coverage[]
  /**
   * Set once a stub was served for this version. One saving per version: the
   * request that follows a withhold is served in full, the same rule the content
   * index already follows, so a covered window can never become unreachable.
   */
  stubbed: boolean
}

/**
 * What survives a read whose bytes are gone: the lines it covered and the
 * sentence the model itself wrote right after it. Pruning erases the bytes, not
 * the conclusion — this is the anchor that keeps the conclusion reachable
 * without pretending the text is still in context.
 */
type Derived = {
  filepath: string
  /** Version the note was taken on; 0 when the read predates version metadata. */
  mtime: number
  size: number
  range: Coverage
  note: string
  /** Set once the note was served, so the request after it is served the bytes. */
  consumed: boolean
}

/**
 * An inspection output the model already received this session from a tool
 * other than `read`: a shell dump, grep hits, a glob listing, a batch DAG.
 * `read` is excluded because it carries an mtime/size proof and a precise
 * file+range stub; these tools only offer "the same bytes came back".
 */
export type Inspection = {
  /** The tool that produced it: "bash", "grep", "glob", "inspect_batch", "repo_overview". */
  tool: string
  chars: number
  /** First line of the output, so the model can locate the earlier block. */
  preview: string
}

type Book = {
  epoch: number
  entries: Map<string, Seen>
  content: Map<string, Tracked>
  produced: Map<string, Produced>
  coverage: Map<string, Covered>
  derived: Map<string, Derived>
  inspections: Map<string, Inspection>
  /** Reads answered from the ledger instead of re-sending bytes (diagnostic). */
  withheld: number
  /** Nothing is written while clean, so a session that never changed is silent. */
  dirty: boolean
}

const sessions = new Map<string, Book>()
const writtenAt = new Map<string, number>()

const decode = Schema.decodeUnknownOption(Schema.UnknownFromJsonString)

/** Directory of the snapshots. Overridable so tests never touch the real state dir. */
function dir(): string {
  return process.env.OPENCODE_READ_LEDGER_DIR ?? path.join(Global.Path.state, "read-ledger")
}

function file(sessionID: string): string {
  return path.join(dir(), `${sessionID.replace(/[^a-zA-Z0-9_-]/g, "_")}.json`)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function isSeen(value: unknown): value is Seen {
  if (!isRecord(value)) return false
  return (
    typeof value.digest === "string" &&
    typeof value.mtime === "number" &&
    typeof value.size === "number" &&
    typeof value.range === "string"
  )
}

function isTracked(value: unknown): value is Tracked {
  if (!isRecord(value)) return false
  return (
    typeof value.filepath === "string" && typeof value.range === "string" && typeof value.withheld === "boolean"
  )
}

function isProduced(value: unknown): value is Produced {
  if (!isRecord(value)) return false
  return (
    typeof value.digest === "string" &&
    typeof value.mtime === "number" &&
    typeof value.size === "number" &&
    typeof value.by === "string" &&
    typeof value.withheld === "boolean"
  )
}

/** A snapshot is honoured only when its shape is intact; anything else loads empty. */
function isCoveredValue(value: unknown): value is { start: number; end: number } {
  return isRecord(value) && typeof value.start === "number" && typeof value.end === "number"
}

function isCovered(value: unknown): value is { mtime: number; size: number; ranges: { start: number; end: number }[]; stubbed?: boolean } {
  if (!isRecord(value)) return false
  if (typeof value.mtime !== "number" || typeof value.size !== "number" || !Array.isArray(value.ranges))
    return false
  if (value.stubbed !== undefined && typeof value.stubbed !== "boolean") return false
  return value.ranges.every(isCoveredValue)
}

/** A snapshot written before `stubbed` existed means "no stub served yet". */
function toCovered(value: { mtime: number; size: number; ranges: Coverage[]; stubbed?: boolean }): Covered {
  return { mtime: value.mtime, size: value.size, ranges: value.ranges, stubbed: value.stubbed === true }
}

function isDerived(value: unknown): value is Derived {
  if (!isRecord(value)) return false
  return (
    typeof value.filepath === "string" &&
    typeof value.mtime === "number" &&
    typeof value.size === "number" &&
    typeof value.note === "string" &&
    typeof value.consumed === "boolean" &&
    isRecord(value.range) &&
    typeof value.range.start === "number" &&
    typeof value.range.end === "number"
  )
}

function parse(text: string): Book | undefined {
  const raw = Option.getOrUndefined(decode(text))
  if (!isRecord(raw) || raw.v !== VERSION) return undefined
  if (typeof raw.epoch !== "number" || !Number.isInteger(raw.epoch)) return undefined
  if (!isRecord(raw.entries) || !isRecord(raw.content)) return undefined
  return {
    epoch: raw.epoch,
    entries: new Map(Object.entries(raw.entries).flatMap(([k, v]) => (isSeen(v) ? [[k, v] as [string, Seen]] : []))),
    content: new Map(
      Object.entries(raw.content).flatMap(([k, v]) => (isTracked(v) ? [[k, v] as [string, Tracked]] : [])),
    ),
    // A snapshot written before PRODUCED existed has no `produced` map: load it
    // empty rather than discarding the whole ledger.
    produced: new Map(
      Object.entries(isRecord(raw.produced) ? raw.produced : {}).flatMap(([k, v]) =>
        isProduced(v) ? [[k, v] as [string, Produced]] : [],
      ),
    ),
    inspections: new Map(
      Object.entries(isRecord(raw.inspections) ? raw.inspections : {}).flatMap(([k, v]) =>
        isRecord(v) && typeof v.tool === "string" && typeof v.chars === "number" && typeof v.preview === "string"
          ? [[k, v as Inspection] as [string, Inspection]]
          : [],
      ),
    ),
    // A snapshot written before COVERAGE existed has no `coverage` map.
    coverage: new Map(
      Object.entries(isRecord(raw.coverage) ? raw.coverage : {}).flatMap(([k, v]) =>
        isCovered(v) ? [[k, toCovered(v)] as [string, Covered]] : [],
      ),
    ),
    derived: new Map(
      Object.entries(isRecord(raw.derived) ? raw.derived : {}).flatMap(([k, v]) =>
        isDerived(v) ? [[k, v] as [string, Derived]] : [],
      ),
    ),
    withheld: typeof raw.withheld === "number" ? raw.withheld : 0,
    dirty: false,
  }
}

function readText(target: string): string {
  return Effect.runSync(
    Effect.try({ try: () => readFileSync(target, "utf8"), catch: () => undefined }).pipe(
      Effect.orElseSucceed(() => ""),
    ),
  )
}

/** Atomic write: a crash can leave a stale snapshot, never a half-written one. */
function persist(sessionID: string, state: Book): void {
  const target = file(sessionID)
  const payload = JSON.stringify({
    v: VERSION,
    epoch: state.epoch,
    entries: Object.fromEntries(state.entries),
    content: Object.fromEntries(state.content),
    produced: Object.fromEntries(state.produced),
    coverage: Object.fromEntries(state.coverage),
    derived: Object.fromEntries(state.derived),
    inspections: Object.fromEntries(state.inspections),
    withheld: state.withheld,
  })
  Effect.runSync(
    Effect.try({
      try: () => {
        mkdirSync(dir(), { recursive: true })
        writeFileSync(`${target}.tmp`, payload)
        renameSync(`${target}.tmp`, target)
      },
      catch: () => undefined,
    }).pipe(Effect.ignore),
  )
  state.dirty = false
  writtenAt.set(sessionID, Date.now())
}

function snapshot(sessionID: string, state: Book): void {
  if (!state.dirty) return
  if (Date.now() - (writtenAt.get(sessionID) ?? 0) < FLUSH_MS) return
  persist(sessionID, state)
}

function ledger(sessionID: string): Book {
  const hit = sessions.get(sessionID)
  if (hit) return hit
  const next = parse(readText(file(sessionID))) ?? {
    epoch: 0,
    entries: new Map(),
    content: new Map(),
    produced: new Map(),
    coverage: new Map(),
    derived: new Map(),
    inspections: new Map(),
    withheld: 0,
    dirty: false,
  }
  if (sessions.size >= MAX_SESSIONS) {
    const oldest = sessions.keys().next()
    if (!oldest.done) {
      const evicted = sessions.get(oldest.value)
      if (evicted?.dirty) persist(oldest.value, evicted)
      sessions.delete(oldest.value)
      writtenAt.delete(oldest.value)
    }
  }
  sessions.set(sessionID, next)
  return next
}

export function key(filepath: string, offset: number, limit: number): string {
  return `${filepath}\u0000${offset}\u0000${limit}`
}

/**
 * The path a file is known by across `read` and the writing tools. `read`
 * resolves the real path on Windows; the writing tools do not, so that
 * normalisation lives here once. Without it, a produced file would never be
 * recognised by the read that follows it.
 */
export function fileKey(filepath: string): string {
  return process.platform === "win32" ? AppFileSystem.normalizePath(filepath) : filepath
}

/** Cheap, allocation-light digest of rendered read output. */
export function digest(output: string): string {
  let h1 = 0x811c9dc5
  let h2 = 0x01000193
  for (let i = 0; i < output.length; i++) {
    const c = output.charCodeAt(i)
    h1 = Math.imul(h1 ^ c, 0x01000193)
    h2 = Math.imul(h2 + c, 0x85ebca6b) ^ (h2 >>> 13)
  }
  return `${(h1 >>> 0).toString(36)}:${(h2 >>> 0).toString(36)}:${output.length}`
}

export function get(sessionID: string, entryKey: string): Seen | undefined {
  return ledger(sessionID).entries.get(entryKey)
}

export function put(sessionID: string, entryKey: string, seen: Seen): void {
  const state = ledger(sessionID)
  state.entries.delete(entryKey)
  state.entries.set(entryKey, seen)
  while (state.entries.size > MAX_ENTRIES) {
    const oldest = state.entries.keys().next()
    if (oldest.done) break
    state.entries.delete(oldest.value)
  }
  state.dirty = true
  snapshot(sessionID, state)
}

/** Record where the bytes behind `digestKey` were sent, keeping any withhold decision. */
export function putContent(sessionID: string, digestKey: string, where: Duplicate): void {
  const state = ledger(sessionID)
  const sent = state.content.get(digestKey)
  state.content.delete(digestKey)
  state.content.set(digestKey, { ...where, withheld: sent?.withheld ?? false })
  while (state.content.size > MAX_CONTENT) {
    const oldest = state.content.keys().next()
    if (oldest.done) break
    state.content.delete(oldest.value)
  }
  state.dirty = true
  snapshot(sessionID, state)
}

/**
 * Record that the model itself produced `filepath` with `content` via `by`
 * (write, edit or apply_patch). A later `read` of the file returns a stub instead
 * of re-sending bytes the model already wrote into its own context; the
 * `(mtime, size)` of the file just after the write is the proof the read checks.
 */
export function recordProduced(
  sessionID: string,
  filepath: string,
  content: string,
  mtime: number,
  size: number,
  by: string,
): void {
  const state = ledger(sessionID)
  const k = fileKey(filepath)
  // An edit moves line numbers: coverage recorded for the previous version would
  // point at the wrong lines, so it dies with the write. A note describes lines
  // that just moved for the same reason.
  state.coverage.delete(k)
  for (const [noteKey, note] of state.derived) if (note.filepath === filepath) state.derived.delete(noteKey)
  state.produced.delete(k)
  state.produced.set(k, { digest: digest(content), mtime, size, by, withheld: false })
  while (state.produced.size > MAX_PRODUCED) {
    const oldest = state.produced.keys().next()
    if (oldest.done) break
    state.produced.delete(oldest.value)
  }
  state.dirty = true
  snapshot(sessionID, state)
}

/**
 * The location of bytes already sent under a *different* key, when this
 * rendering may be withheld. Identity is the content digest alone: the same
 * rendering can be produced by several keys (another limit, another spelling of
 * the path), and those bytes are in context whatever key produced them.
 *
 * Withholds at most once per digest and per epoch: the second request for the
 * same content returns `undefined`, so the caller sends the bytes. That bound is
 * what makes the dedup livelock-free.
 */
export function duplicateOf(sessionID: string, digestKey: string): Duplicate | undefined {
  const state = ledger(sessionID)
  const sent = state.content.get(digestKey)
  if (!sent || sent.withheld) return undefined
  sent.withheld = true
  state.dirty = true
  snapshot(sessionID, state)
  return sent
}

/**
 * Withhold the bytes of a file the model produced earlier in this session, when
 * `(mtime, size)` still prove it unchanged. Withheld at most once per produced
 * version and per epoch, so the request after a withhold always receives bytes.
 * `undefined` means the caller must render and send the file.
 */
export function takeProduced(
  sessionID: string,
  filepath: string,
  mtime: number,
  size: number,
): Produced | undefined {
  const state = ledger(sessionID)
  const hit = state.produced.get(fileKey(filepath))
  if (!hit || hit.withheld) return undefined
  if (!provenUnchanged(hit, mtime, size)) return undefined
  hit.withheld = true
  state.dirty = true
  snapshot(sessionID, state)
  return hit
}

/** The compaction generation this session's dedup decisions belong to. */
export function epoch(sessionID: string): number {
  return ledger(sessionID).epoch
}

/**
 * True when `(mtime, size)` prove the file cannot have changed since `seen`, so
 * the re-read can be answered without touching the disk at all.
 */
export function provenUnchanged(seen: { mtime: number; size: number }, mtime: number, size: number): boolean {
  // mtime 0 means the platform gave us no timestamp — never claim proof from it.
  return seen.mtime !== 0 && mtime !== 0 && seen.mtime === mtime && seen.size === size
}

/** Sorted union of `ranges`: overlapping and adjacent spans become one. */
export function mergeCoverage(ranges: readonly Coverage[]): Coverage[] {
  const sorted = ranges.filter((range) => range.end > range.start).toSorted((a, b) => a.start - b.start)
  const merged: Coverage[] = []
  for (const range of sorted) {
    const last = merged[merged.length - 1]
    if (last && range.start <= last.end) last.end = Math.max(last.end, range.end)
    else merged.push({ start: range.start, end: range.end })
  }
  return merged
}

/**
 * `window` minus `covered`: the spans a read still owes the model, in order.
 * Empty means every line of the window is already in context.
 */
export function uncovered(window: Coverage, covered: readonly Coverage[]): Coverage[] {
  const missing: Coverage[] = []
  let cursor = window.start
  for (const range of mergeCoverage(covered)) {
    if (range.end <= cursor) continue
    if (range.start >= window.end) break
    if (range.start > cursor) missing.push({ start: cursor, end: Math.min(range.start, window.end) })
    cursor = Math.max(cursor, range.end)
    if (cursor >= window.end) break
  }
  if (cursor < window.end) missing.push({ start: cursor, end: window.end })
  return missing
}

export type Held = {
  /** Every span of this window the model already holds, merged (empty once stubbed). */
  ranges: Coverage[]
  /** What of the window it does not hold yet. */
  missing: Coverage[]
  /**
   * A stub was already served for this file version: the caller must serve the
   * bytes, and must not let another index withhold them either.
   */
  stubbed: boolean
}

/**
 * What of `window` the model already holds for this file version.
 *
 * Coverage is line coverage, so it is only meaningful for the exact bytes it was
 * recorded on: a different `(mtime, size)` means the lines may have moved, and
 * the record is dropped rather than trusted. A stub that points at the wrong
 * lines is worse than re-sending them.
 */
export function heldLines(
  sessionID: string,
  filepath: string,
  mtime: number,
  size: number,
  window: Coverage,
): Held {
  const state = ledger(sessionID)
  const k = fileKey(filepath)
  const held = state.coverage.get(k)
  const whole = window.end > window.start ? [window] : []
  if (!held) return { ranges: [], missing: whole, stubbed: false }
  if (!provenUnchanged(held, mtime, size)) {
    // The version we recorded is gone: drop it instead of carrying a dead entry.
    state.coverage.delete(k)
    state.dirty = true
    return { ranges: [], missing: whole, stubbed: false }
  }
  // One saving per file version, so a reachable request is never stub-walled.
  if (held.stubbed) return { ranges: [], missing: whole, stubbed: true }
  const ranges = mergeCoverage(held.ranges)
  return { ranges, missing: uncovered(window, ranges), stubbed: false }
}

/** Record that a stub was served for this version: the next request gets the bytes. */
export function markCoveredStub(sessionID: string, filepath: string, mtime: number, size: number): void {
  const state = ledger(sessionID)
  const held = state.coverage.get(fileKey(filepath))
  if (!held || held.stubbed || !provenUnchanged(held, mtime, size)) return
  held.stubbed = true
  state.dirty = true
  snapshot(sessionID, state)
}

/** Record that `window` of this file version reached the model's context. */
export function recordCoverage(
  sessionID: string,
  filepath: string,
  mtime: number,
  size: number,
  window: Coverage,
): void {
  if (window.end <= window.start) return
  const state = ledger(sessionID)
  const k = fileKey(filepath)
  const held = state.coverage.get(k)
  const previous = held && provenUnchanged(held, mtime, size) ? held.ranges : []
  state.coverage.delete(k)
  state.coverage.set(k, { mtime, size, ranges: mergeCoverage([...previous, window]), stubbed: false })
  while (state.coverage.size > MAX_COVERAGE) {
    const oldest = state.coverage.keys().next()
    if (oldest.done) break
    state.coverage.delete(oldest.value)
  }
  state.dirty = true
  snapshot(sessionID, state)
}

/** Line numbers move with a write: forget what was known about this file's lines. */
export function clearCoverage(sessionID: string, filepath: string): void {
  const state = ledger(sessionID)
  if (!state.coverage.delete(fileKey(filepath))) return
  state.dirty = true
  snapshot(sessionID, state)
}

/** "12-40,45-90": the merged span of those ranges, in the stub's own notation. */
export function renderCoverage(ranges: readonly Coverage[]): string {
  return mergeCoverage(ranges)
    .map((range) => `${range.start}-${range.end - 1}`)
    .join(",")
}

/** One note left by a read whose bytes were pruned, and the window it was taken on. */
export type DerivedNote = { range: Coverage; note: string }

/**
 * Record what a read concluded, when its bytes are about to leave the context.
 * `note` is the model's own visible text taken right after that read: nothing is
 * inferred, so a read that produced no sentence leaves no note at all.
 */
export function recordDerived(
  sessionID: string,
  input: { filepath: string; mtime: number; size: number; range: Coverage; note: string },
): void {
  const note = input.note.trim()
  if (!note || input.range.end <= input.range.start) return
  const state = ledger(sessionID)
  const k = `${fileKey(input.filepath)}\u0000${input.range.start}-${input.range.end}`
  state.derived.delete(k)
  state.derived.set(k, {
    filepath: input.filepath,
    mtime: input.mtime,
    size: input.size,
    range: { start: input.range.start, end: input.range.end },
    note: note.slice(0, MAX_NOTE_CHARS),
    consumed: false,
  })
  while (state.derived.size > MAX_DERIVED) {
    const oldest = state.derived.keys().next()
    if (oldest.done) break
    state.derived.delete(oldest.value)
  }
  state.dirty = true
  snapshot(sessionID, state)
}

/**
 * Notes covering `window` that were not served yet. A note taken on another
 * version is skipped: the lines it describes may have moved since.
 */
export function derivedFor(
  sessionID: string,
  filepath: string,
  mtime: number,
  size: number,
  window: Coverage,
): DerivedNote[] {
  const notes: DerivedNote[] = []
  const wanted = fileKey(filepath)
  for (const note of ledger(sessionID).derived.values()) {
    if (note.consumed || fileKey(note.filepath) !== wanted) continue
    if (note.mtime !== 0 && mtime !== 0 && !provenUnchanged(note, mtime, size)) continue
    if (note.range.end <= window.start || note.range.start >= window.end) continue
    notes.push({ range: note.range, note: note.note })
    if (notes.length >= 3) break
  }
  return notes
}

/** The notes were served: the request that follows is served the bytes. */
export function consumeDerived(sessionID: string, filepath: string): void {
  const state = ledger(sessionID)
  const wanted = fileKey(filepath)
  let touched = false
  for (const note of state.derived.values()) {
    if (fileKey(note.filepath) !== wanted || note.consumed) continue
    note.consumed = true
    touched = true
  }
  if (!touched) return
  state.dirty = true
  snapshot(sessionID, state)
}

/**
 * The stub that answers a read with what was concluded, not with the text. It
 * says plainly that the bytes are gone, so a note is never mistaken for them.
 */
export function derivedStub(filepath: string, notes: readonly DerivedNote[], total: number): string {
  return [
    `<path>${filepath}</path>`,
    `<type>file</type>`,
    `<derived>`,
    `Lines ${notes.map((note) => `${note.range.start}-${note.range.end - 1}`).join(",")} were read earlier this session and their bytes were pruned from the context (${total} lines in the file).`,
    `What you concluded then:`,
    ...notes.map((note) => `- ${note.note}`),
    `This is a note, not the text: read again for the exact bytes — this note is not shown twice.`,
    `</derived>`,
  ].join("\n")
}

/** The line window a rendered `read` output covers, taken from its own numbering. */
export function renderedRange(output: string): Coverage | undefined {
  const body = output.slice(Math.max(0, output.indexOf("<content>")))
  let start = Number.NaN
  let end = Number.NaN
  for (const line of body.split("\n")) {
    const match = /^(\d+): /.exec(line)
    if (!match) continue
    const number = Number(match[1])
    if (Number.isNaN(start)) start = number
    end = number
  }
  if (Number.isNaN(start) || Number.isNaN(end)) return undefined
  return { start, end: end + 1 }
}

/** The stub returned in place of bytes the model already holds. */
export function stub(filepath: string, seen: Seen): string {
  return [
    `<path>${filepath}</path>`,
    `<type>file</type>`,
    `<unchanged>`,
    `Unchanged since your earlier read this session (${seen.range}); its content is already in your context above.`,
    `Use it from there — do not re-read it, here or through the shell.`,
    `</unchanged>`,
  ].join("\n")
}

/** The stub returned in place of bytes already sent under a different key. */
export function duplicateStub(filepath: string, where: Duplicate): string {
  return [
    `<path>${filepath}</path>`,
    `<type>file</type>`,
    `<duplicate>`,
    `Already in your context: identical content returned earlier this session as ${where.range} of ${where.filepath}.`,
    `Use it from there — do not re-read.`,
    `</duplicate>`,
  ].join("\n")
}

/**
 * The stub returned when every line of the request is already in context under a
 * different window: the model holds the bytes, only its anchor moved.
 */
export function coveredStub(filepath: string, ranges: readonly Coverage[], total: number): string {
  return [
    `<path>${filepath}</path>`,
    `<type>file</type>`,
    `<covered>`,
    `Lines ${renderCoverage(ranges)} are already in your context from earlier reads this session (${total} lines in the file).`,
    `Use them from there — do not re-read.`,
    `</covered>`,
  ].join("\n")
}

/** The marker printed in place of lines a read withheld because they are held. */
export function elision(range: Coverage): string {
  return `... lines ${range.start}-${range.end - 1} already in your context from an earlier read (not re-sent) ...`
}

/** The stub returned in place of bytes the model itself produced this session. */
export function producedStub(filepath: string, produced: Produced): string {
  return [
    `<path>${filepath}</path>`,
    `<type>file</type>`,
    `<produced>`,
    `Unchanged since your ${produced.by} call earlier this session — that call is the last thing that touched it.`,
    `You already hold its current content from what you sent; use it from there and do not re-read.`,
    `</produced>`,
  ].join("\n")
}

/** Force the snapshot of one session, or of every loaded session. */
export function flush(sessionID?: string): void {
  if (sessionID === undefined) {
    for (const [id, state] of sessions) if (state.dirty) persist(id, state)
    return
  }
  const state = ledger(sessionID)
  if (state.dirty) persist(sessionID, state)
}

/**
 * Forget a session's ledger and open a new epoch. Called by compaction, whose
 * dropped bytes must never be pointed at by a later stub; the clear is written
 * out so it survives a restart. Without an argument this is the test hook and
 * also removes the snapshots this process wrote.
 */
export function reset(sessionID?: string): void {
  if (sessionID === undefined) {
    for (const id of writtenAt.keys())
      Effect.runSync(
        Effect.try({ try: () => rmSync(file(id), { force: true }), catch: () => undefined }).pipe(Effect.ignore),
      )
    sessions.clear()
    writtenAt.clear()
    return
  }
  const state = ledger(sessionID)
  state.entries.clear()
  state.content.clear()
  state.produced.clear()
  state.coverage.clear()
  state.derived.clear()
  state.inspections.clear()
  state.epoch += 1
  state.dirty = true
  persist(sessionID, state)
}

/**
 * Test/maintenance hook: drop in-memory state without writing anything, which
 * is exactly what a process restart does. The next access reloads the snapshot.
 */
export function unload(sessionID?: string): void {
  if (sessionID === undefined) sessions.clear()
  else sessions.delete(sessionID)
}

/** One file whose bytes the model already holds in this session. */
export type Holding = {
  filepath: string
  /** Human-readable range, e.g. "lines 303-352 of 1200". */
  range: string
}

/**
 * What the model already holds, most recently read first. The prompt renders
 * this *before* the model acts, so it can skip a read instead of learning the
 * saving only from the post-hoc stub that answers it.
 */
export function holdings(sessionID: string, max = 64): Holding[] {
  const result: Holding[] = []
  // Map insertion order is oldest-first; the reverse gives the freshest reads.
  for (const [entryKey, seen] of [...ledger(sessionID).entries].reverse()) {
    const filepath = entryKey.split("\u0000")[0]
    if (!filepath) continue
    result.push({ filepath, range: seen.range })
    if (result.length >= max) break
  }
  return result
}

/** Record that a read was answered from the ledger instead of re-sending bytes. */
export function noteWithheld(sessionID: string): void {
  const state = ledger(sessionID)
  state.withheld += 1
  state.dirty = true
}

/** Bounded diagnostic view: what is held, and how many reads it spared. */
export function stats(sessionID: string): { entries: number; held: number; withheld: number; epoch: number } {
  const state = ledger(sessionID)
  return { entries: state.entries.size, held: state.content.size, withheld: state.withheld, epoch: state.epoch }
}

/** Inspection tools whose repeated output is worth withholding. */
export const INSPECTION_DEDUPE_TOOLS: ReadonlySet<string> = new Set([
  "bash",
  "grep",
  "glob",
  "inspect_batch",
  "repo_overview",
])

/** Below this, the stub would cost more context than the bytes it replaces. */
const MIN_INSPECTION_CHARS = 800

function firstLine(output: string): string {
  const line = (output.split("\n", 1)[0] ?? "").trim()
  return line.length > 160 ? `${line.slice(0, 157)}…` : line
}

function inspectionStub(previous: Inspection): string {
  return [
    "<duplicate>",
    `Identical output to your earlier ${previous.tool} call this session (${previous.chars} chars) — it is already in your context above.`,
    `First line then: ${previous.preview}`,
    `Use it from there instead of re-running the same command.`,
    "</duplicate>",
  ].join("\n")
}

/**
 * Answer a repeated inspection output from the ledger. The tool has still
 * *run*: only the rendering is withheld, so side effects (a build, a mutation)
 * are never skipped. Returns `undefined` the first time — recording the output
 * and rendering it in full — and the stub afterwards. Outputs below
 * MIN_INSPECTION_CHARS are always rendered: the stub would cost more than it
 * saves, and a short output means something by itself.
 */
export function withholdInspection(sessionID: string, tool: string, output: string): string | undefined {
  if (output.length < MIN_INSPECTION_CHARS) return undefined
  const state = ledger(sessionID)
  const digestKey = digest(output)
  const previous = state.inspections.get(digestKey)
  if (!previous) {
    state.inspections.set(digestKey, { tool, chars: output.length, preview: firstLine(output) })
    state.dirty = true
    return undefined
  }
  state.withheld += 1
  state.dirty = true
  return inspectionStub(previous)
}

export * as ReadLedger from "./read-ledger"
