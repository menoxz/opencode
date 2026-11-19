/**
 * Periodic SQLite maintenance.
 *
 * Measured problem (see AUDIT-opencodev2.md, D7): the local install reached
 * 7.6 GB — `opencode.db` 2.87 GB plus an `opencode.db-wal` of 4.85 GB that was
 * never checkpointed. The connection runs a single `wal_checkpoint(PASSIVE)`
 * when the database is opened and nothing afterwards, so a long-lived process
 * lets the write-ahead log grow without bound. A PASSIVE checkpoint also never
 * truncates the file: it only copies pages back, leaving the WAL at its high
 * water mark forever.
 *
 * Three operations, deliberately separated by risk:
 *
 *  - `checkpoint` is lossless. It reclaims the WAL and runs automatically.
 *  - The retention sweeps destroy history. They are opt-in through
 *    `OPENCODE_PART_RETENTION_DAYS` and `OPENCODE_SESSION_MESSAGE_RETENTION_DAYS`
 *    and never run unless asked, because silently deleting a user's transcripts
 *    to save disk is not a trade the harness gets to make on its own.
 *  - `census` and `cleanup` are explicit operator commands. `census` is read-only
 *    and deletes nothing; `cleanup` only acts with `apply: true`.
 *
 * Re-measured on the live install (2026-11-19, before the first cleanup):
 * `~/.local/share/opencodev2/opencode.db` was 5.08 GB for 1 263 sessions —
 * `part` 1 464 MB, `message` 1 385 MB (of which 1 361 MB was `$.summary` diff
 * payload, up to 34.8 MB in one row), `session_message` 880 MB, and an abandoned
 * `session_message_newer_backup` of 880 MB left by the 2026-10-18 schema repair.
 * Two causes of structural growth are therefore not covered by a single sweep:
 *
 *  - the v2 control-plane log (`session_message`) duplicates the v1 transcript
 *    (`message` + `part`) — measured at 2.3 GB of the same conversations stored
 *    twice, which is why it gets its own retention window;
 *  - the pre-SQLite JSON storage and repair backups are never removed, which is
 *    what `legacyStorage` / `duplicateTables` measure and `cleanup` reclaims.
 */
import * as Log from "@opencode-ai/core/util/log"
import { existsSync, readdirSync, rmSync, statSync } from "fs"
import path from "path"

const log = Log.create({ service: "storage.maintenance" })

/** How often the WAL is truncated in a long-lived process. */
export const CHECKPOINT_INTERVAL_MS = 5 * 60_000

/**
 * Anything that can execute a raw statement. The main database exposes `run`
 * (drizzle), while the memory and eval databases expose `exec` (raw sqlite);
 * both are accepted so one maintenance pass serves every connection.
 */
type Runner = { run: (query: string) => unknown } | { exec: (query: string) => unknown }

function execute(db: Runner, query: string): unknown {
  return "run" in db ? db.run(query) : db.exec(query)
}

/**
 * Truncate the write-ahead log. TRUNCATE (not PASSIVE) is what actually shrinks
 * the file on disk. Returns false when SQLite was busy, which is harmless — the
 * next tick retries.
 */
export function checkpoint(db: Runner): boolean {
  const outcome = attempt(() => execute(db, "PRAGMA wal_checkpoint(TRUNCATE)"))
  if (!outcome) log.debug("wal checkpoint skipped, database busy")
  return outcome
}

/** Retention window in days, or undefined when retention is disabled. */
export function retentionDays(env: Record<string, string | undefined> = process.env): number | undefined {
  const raw = Number(env["OPENCODE_PART_RETENTION_DAYS"])
  return Number.isFinite(raw) && raw > 0 ? raw : undefined
}

/**
 * Retention window in days for the v2 control-plane log, or undefined when it is
 * disabled.
 *
 * A second window rather than reusing `OPENCODE_PART_RETENTION_DAYS` because the
 * two deletions do not cost the same thing. Purging `part` keeps an old session
 * readable (text and reasoning stay, only tool output goes). Purging
 * `session_message` drops whole control-plane rows, so the history survives only
 * in the v1 transcript (`message` + `part`) and the v2 endpoint stops returning
 * those sessions — a different trade, for a different reader, so it gets its own
 * switch.
 */
export function sessionRetentionDays(env: Record<string, string | undefined> = process.env): number | undefined {
  const raw = Number(env["OPENCODE_SESSION_MESSAGE_RETENTION_DAYS"])
  return Number.isFinite(raw) && raw > 0 ? raw : undefined
}

export function cutoff(days: number, now = Date.now()): number {
  return now - days * 24 * 60 * 60 * 1000
}

/**
 * Drop message parts older than the cutoff. Only `tool` parts are removed: they
 * hold the large outputs (172 MB over 45 days in the audit) while text and
 * reasoning parts are what make an old session still readable.
 */
export function purgeOldParts(db: Runner, before: number): boolean {
  return attempt(() =>
    execute(
      db,
      `DELETE FROM part WHERE time_created < ${Math.floor(before)} AND json_extract(data, '$.type') = 'tool'`,
    ),
  )
}

/**
 * Drop whole `session_message` rows older than the cutoff.
 *
 * `session_message` is the v2 control-plane log read by `src/v2/session.ts`; the
 * v1 projector's `message`/`part` rows are the durable transcript, so this sweep
 * removes the duplicated v2 copy without touching `part` history.
 */
export function purgeOldSessionMessages(db: Runner, before: number): boolean {
  return attempt(() => execute(db, `DELETE FROM session_message WHERE time_created < ${Math.floor(before)}`))
}

/**
 * Strip the `$.summary` diff payload from messages older than the cutoff.
 *
 * `SessionSummary.summarize` already stores a lean summary (file, counters,
 * status — `session/lean-diff.ts`), but databases written before that fix carry
 * full patches in `message.data.summary`: 1 361 MB measured on this install, up
 * to 34.8 MB in a single row. Trimming them keeps the message readable (the
 * whole point of a summary) and no longer ships megabytes to the model on replay.
 */
export function trimOldSummaries(db: Runner, before: number): boolean {
  return attempt(() =>
    execute(
      db,
      `UPDATE message SET data = json_remove(data, '$.summary')` +
        ` WHERE time_created < ${Math.floor(before)} AND json_extract(data, '$.summary') IS NOT NULL`,
    ),
  )
}

// A failed maintenance pass must never take the process down: the database is
// still perfectly usable with a large WAL, and SQLITE_BUSY is an expected
// outcome under concurrent writers rather than a fault.
function attempt(work: () => unknown): boolean {
  try {
    work()
    return true
  } catch (error) {
    log.debug("maintenance step failed", { error: error instanceof Error ? error.message : String(error) })
    return false
  }
}

/**
 * Directories of the pre-SQLite JSON store. `storage.ts` migration 2 copies them
 * into the database and `storage/migration` records the level reached, but the
 * files were left in place: 1 016 MB over 24 183 files measured 2026-11-19, all
 * last written on 2026-03-09 while the database was already authoritative.
 * `session_diff` is deliberately absent — `SessionSummary` still writes it.
 */
export const LEGACY_JSON_DIRS = ["message", "part", "project", "session", "todo"] as const

export type LegacyDir = { name: string; files: number; bytes: number }

function walk(dir: string): { files: number; bytes: number } {
  let files = 0
  let bytes = 0
  const stack = [dir]
  while (stack.length) {
    const current = stack.pop()
    if (!current) break
    let entries
    try {
      entries = readdirSync(current, { withFileTypes: true })
    } catch {
      continue
    }
    for (const entry of entries) {
      const full = path.join(current, entry.name)
      if (entry.isDirectory()) {
        stack.push(full)
        continue
      }
      if (!entry.isFile()) continue
      files += 1
      bytes += statSync(full, { throwIfNoEntry: false })?.size ?? 0
    }
  }
  return { files, bytes }
}

/** Measure the migrated JSON directories that are still on disk. Read-only. */
export function legacyStorage(root: string): LegacyDir[] {
  const out: LegacyDir[] = []
  for (const name of LEGACY_JSON_DIRS) {
    const dir = path.join(root, name)
    if (!existsSync(dir)) continue
    out.push({ name, ...walk(dir) })
  }
  return out
}

/**
 * Remove the migrated JSON directories, or only measure them when `apply` is
 * false. Deletion is opt-in at the call site (`opencode db cleanup --apply`).
 */
export function purgeLegacyStorage(root: string, options: { apply?: boolean } = {}): { removed: LegacyDir[]; bytes: number } {
  const removed = legacyStorage(root)
  const bytes = removed.reduce((total, item) => total + item.bytes, 0)
  if (!options.apply) return { removed, bytes }
  for (const item of removed) {
    try {
      rmSync(path.join(root, item.name), { recursive: true, force: true })
      log.info("removed migrated json storage", { name: item.name, files: item.files, bytes: item.bytes })
    } catch (error) {
      log.warn("failed to remove migrated json storage", {
        name: item.name,
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }
  return { removed, bytes }
}

export type DuplicateTable = { name: string; rows: number; chars: number }

/**
 * Tables the 2026-10-18 schema repair left behind (`*_newer_backup`). The repair
 * renamed the newer-shaped table, recreated the repo shape and copied the rows
 * back, so the backup is a second copy of the same events: 53 962 rows and
 * 880 MB measured on this install, frozen on 2026-10-17. Nothing reads it.
 */
export function duplicateTables(db: Queryable): DuplicateTable[] {
  let names: { name: string }[]
  try {
    names = query(
      db,
      `SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE '%\\_newer\\_backup' ESCAPE '\\'`,
    ) as { name: string }[]
  } catch {
    return []
  }
  const out: DuplicateTable[] = []
  for (const entry of names) {
    try {
      const sizes = query(
        db,
        `SELECT COUNT(*) AS rows, COALESCE(SUM(LENGTH(data)), 0) AS chars FROM "${entry.name}"`,
      ) as { rows: number; chars: number }[]
      out.push({ name: entry.name, rows: sizes[0]?.rows ?? 0, chars: sizes[0]?.chars ?? 0 })
    } catch {
      // A backup table without a `data` column is not one of ours: skip it.
    }
  }
  return out
}

/** Drop the repair backups, or only measure them when `apply` is false. */
export function dropDuplicateTables(db: Runner & Queryable, options: { apply?: boolean } = {}): DuplicateTable[] {
  const found = duplicateTables(db)
  if (!options.apply) return found
  for (const table of found) {
    if (attempt(() => execute(db, `DROP TABLE IF EXISTS "${table.name}"`))) {
      log.info("dropped repair backup table", { table: table.name, rows: table.rows, bytes: table.chars })
    }
  }
  return found
}

export type Census = {
  totalParts: number
  byType: Record<string, { parts: number; chars: number }>
  /** `session_message` rows a session retention window would delete. */
  oldSessionMessages: { rows: number; chars: number }
  /** `$.summary` payload a summary trim would drop. */
  oldSummaryPayload: { rows: number; chars: number }
  /** Repair backups still on disk. */
  duplicateTables: DuplicateTable[]
  dbBytes: number
  /** Bytes held by non-free pages; the gap with dbBytes is what VACUUM can return. */
  liveBytes: number
}

/**
 * Anything that can hand back rows for a raw statement. The main database is
 * the drizzle handle (`all`); a raw sqlite handle reads through `query()`. Both
 * are accepted so the census can be pointed at either side of the same file.
 */
type Queryable = { all: (query: string) => unknown[] } | { query: (query: string) => { all: () => unknown[] } }

function query(db: Queryable, sql: string): unknown[] {
  return "all" in db ? db.all(sql) : db.query(sql).all()
}

function measure<T>(db: Queryable, sql: string, fallback: T): T {
  try {
    const rows = query(db, sql) as T[]
    return rows[0] ?? fallback
  } catch {
    return fallback
  }
}

/**
 * Measure what a retention window would cover, without deleting a byte.
 *
 * Read-only by construction: the statements emitted are `SELECT`s and nothing
 * else. The `pragma_*` functions are table-valued *readers* — no mutating
 * `PRAGMA`, no `wal_checkpoint`. `freelist_count` comes from
 * `pragma_freelist_count` because `pragma_page_count` exposes no such column.
 *
 * The `part` section established the neutral value: a handle that throws (locked,
 * busy, closed) yields zeros, so measuring can never be the reason a command
 * fails. The newer sections are individually tolerant for the same reason — an
 * older database has no `session_message` table at all.
 */
export function census(db: Queryable, before: number): Census {
  const at = Math.floor(before)
  const neutral: Census = {
    totalParts: 0,
    byType: {},
    oldSessionMessages: { rows: 0, chars: 0 },
    oldSummaryPayload: { rows: 0, chars: 0 },
    duplicateTables: [],
    dbBytes: 0,
    liveBytes: 0,
  }

  const grouped = (() => {
    try {
      return query(
        db,
        `SELECT json_extract(data,'$.type') AS type, count(*) AS parts, COALESCE(sum(length(data)),0) AS chars
     FROM part WHERE time_created < ${at}
     GROUP BY type`,
      ) as { type?: string | null; parts: number; chars: number }[]
    } catch {
      return undefined
    }
  })()
  if (!grouped) return neutral

  const byType: Record<string, { parts: number; chars: number }> = {}
  let totalParts = 0
  for (const row of grouped) {
    const type = row.type ?? "unknown"
    byType[type] = { parts: row.parts, chars: row.chars }
    totalParts += row.parts
  }

  const sizes = measure(
    db,
    `SELECT (SELECT page_count FROM pragma_page_count) * (SELECT page_size FROM pragma_page_size) AS db,
            ((SELECT page_count FROM pragma_page_count) - (SELECT freelist_count FROM pragma_freelist_count)) * (SELECT page_size FROM pragma_page_size) AS free`,
    { db: 0, free: 0 },
  )

  return {
    totalParts,
    byType,
    oldSessionMessages: measure(
      db,
      `SELECT COUNT(*) AS rows, COALESCE(SUM(LENGTH(data)),0) AS chars FROM session_message WHERE time_created < ${at}`,
      { rows: 0, chars: 0 },
    ),
    oldSummaryPayload: measure(
      db,
      `SELECT COUNT(*) AS rows, COALESCE(SUM(LENGTH(json_extract(data,'$.summary'))),0) AS chars
       FROM message WHERE time_created < ${at} AND json_extract(data,'$.summary') IS NOT NULL`,
      { rows: 0, chars: 0 },
    ),
    duplicateTables: duplicateTables(db),
    dbBytes: sizes.db ?? 0,
    liveBytes: sizes.free ?? 0,
  }
}

/**
 * Trace the retention refusal. The absence of a purge is announced rather than
 * left to be inferred: an operator who does not learn the window is empty
 * cannot weigh what deleting inside it would buy.
 */
export function logRetentionOff(env: Record<string, string | undefined> = process.env): boolean {
  if (retentionDays(env) !== undefined || sessionRetentionDays(env) !== undefined) return false
  log.info("no retention configured — nothing is ever deleted", {
    census: "run `opencode db census` to measure",
  })
  return true
}

/**
 * Minimum gap between two purge sweeps.
 *
 * `part_time_created_idx` (migration 20260816133346) makes the sweep an index
 * range scan rather than a full scan of the largest table in the database, so
 * the cost is bounded. It is still a write transaction against a multi-GB file:
 * checkpointing stays frequent because it is cheap, purging stays rare because
 * it is not free.
 */
export const PURGE_INTERVAL_MS = 6 * 60 * 60 * 1000

let lastPurge = 0

/**
 * One full maintenance pass. Safe to call on a timer.
 *
 * Both retention windows share the throttle: they are separate switches but the
 * same write cost, and an operator who enables both means one sweep, not two.
 */
export function maintain(db: Runner, env: Record<string, string | undefined> = process.env, now = Date.now()): void {
  if (now - lastPurge >= PURGE_INTERVAL_MS) {
    lastPurge = now
    const partDays = retentionDays(env)
    if (partDays !== undefined) purgeOldParts(db, cutoff(partDays, now))
    const sessionDays = sessionRetentionDays(env)
    if (sessionDays !== undefined) purgeOldSessionMessages(db, cutoff(sessionDays, now))
  }
  checkpoint(db)
}

/** Test hook: forget when the last purge ran. */
export function resetPurgeClock(): void {
  lastPurge = 0
}

/**
 * WAL size above which reclamation is worth doing eagerly.
 *
 * A healthy WAL is a few MB and is handled fine by the periodic timer; paying
 * a truncation cost on every process start would be waste. This threshold means
 * the eager path is a no-op in normal use and only engages once the file has
 * actually drifted.
 */
export const WAL_TRUNCATE_THRESHOLD_BYTES = 64 * 1024 * 1024

export function walPath(databasePath: string): string {
  return `${databasePath}-wal`
}

/** True when the WAL has drifted far enough to be worth truncating. */
export function shouldTruncateWal(walBytes: number | undefined, threshold = WAL_TRUNCATE_THRESHOLD_BYTES): boolean {
  return walBytes !== undefined && walBytes >= threshold
}

/**
 * Checkpoint at connection open, truncating when the WAL has drifted.
 *
 * This replaces the unconditional `wal_checkpoint(PASSIVE)` that ran here
 * before. PASSIVE copies pages back but never shrinks the file, which is how
 * the audited install kept a 4.85 GB write-ahead log while "checkpointing" on
 * every single open.
 *
 * Open time is deliberately chosen over process exit: an `exit` handler runs
 * after the SQLite handle has been finalized, so the checkpoint throws and is
 * swallowed — measured, not assumed. The periodic timer covers long-lived
 * processes; this covers every short CLI run, on the run following the drift.
 */
export function checkpointOnOpen(db: Runner, databasePath: string, threshold?: number): boolean {
  const bytes = attemptValue(() => statSizeSync(walPath(databasePath)))
  if (!shouldTruncateWal(bytes, threshold)) return attempt(() => execute(db, "PRAGMA wal_checkpoint(PASSIVE)"))
  log.info("reclaiming oversized WAL at open", { bytes })
  return checkpoint(db)
}

function statSizeSync(file: string): number | undefined {
  return statSync(file, { throwIfNoEntry: false })?.size
}

function attemptValue<T>(work: () => T): T | undefined {
  try {
    return work()
  } catch {
    return undefined
  }
}

/**
 * Start the periodic pass. The timer is unref'd so it never keeps a CLI process
 * alive. Returns a stop function.
 *
 * `purge` must stay false for any database without a `part` table — the memory
 * and eval stores are separate SQLite files that only need WAL reclamation.
 *
 * Scheduling is idempotent per connection: a layer rebuilt twice cannot end up
 * with two timers hammering the same file.
 */
export function schedule(
  db: Runner,
  options: { intervalMs?: number; purge?: boolean } = {},
): () => void {
  if (scheduled.has(db)) return () => {}
  scheduled.add(db)

  const purge = options.purge ?? true
  const timer = setInterval(() => maintain(db, purge ? process.env : {}), options.intervalMs ?? CHECKPOINT_INTERVAL_MS)
  timer.unref?.()
  return () => {
    clearInterval(timer)
    scheduled.delete(db)
  }
}

const scheduled = new WeakSet<object>()

export * as StorageMaintenance from "./maintenance"
