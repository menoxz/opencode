import type { Argv } from "yargs"
import { spawn } from "child_process"
import path from "path"
import { Database } from "@/storage/db"
import { drizzle } from "drizzle-orm/bun-sqlite"
import { Database as BunDatabase } from "bun:sqlite"
import { StorageMaintenance } from "@/storage/maintenance"
import { UI } from "../ui"
import { cmd } from "./cmd"
import { JsonMigration } from "@/storage/json-migration"
import { EOL } from "os"
import { errorMessage } from "../../util/error"

const QueryCommand = cmd({
  command: "$0 [query]",
  describe: "open an interactive sqlite3 shell or run a query",
  builder: (yargs: Argv) => {
    return yargs
      .positional("query", {
        type: "string",
        describe: "SQL query to execute",
      })
      .option("format", {
        type: "string",
        choices: ["json", "tsv"],
        default: "tsv",
        describe: "Output format",
      })
  },
  handler: async (args: { query?: string; format: string }) => {
    const query = args.query as string | undefined
    if (query) {
      const db = new BunDatabase(Database.getPath(), { readonly: true })
      try {
        const result = db.query(query).all() as Record<string, unknown>[]
        if (args.format === "json") {
          console.log(JSON.stringify(result, null, 2))
        } else if (result.length > 0) {
          const keys = Object.keys(result[0])
          console.log(keys.join("\t"))
          for (const row of result) {
            console.log(keys.map((k) => row[k]).join("\t"))
          }
        }
      } catch (err) {
        UI.error(errorMessage(err))
        process.exit(1)
      }
      db.close()
      return
    }
    const child = spawn("sqlite3", [Database.getPath()], {
      stdio: "inherit",
    })
    await new Promise((resolve) => child.on("close", resolve))
  },
})

const PathCommand = cmd({
  command: "path",
  describe: "print the database path",
  handler: () => {
    console.log(Database.getPath())
  },
})

const MigrateCommand = cmd({
  command: "migrate",
  describe: "migrate JSON data to SQLite (merges with existing data)",
  handler: async () => {
    const sqlite = new BunDatabase(Database.getPath())
    const tty = process.stderr.isTTY
    const width = 36
    const orange = "\x1b[38;5;214m"
    const muted = "\x1b[0;2m"
    const reset = "\x1b[0m"
    let last = -1
    if (tty) process.stderr.write("\x1b[?25l")
    try {
      const stats = await JsonMigration.run(drizzle({ client: sqlite }), {
        progress: (event) => {
          const percent = Math.floor((event.current / event.total) * 100)
          if (percent === last) return
          last = percent
          if (tty) {
            const fill = Math.round((percent / 100) * width)
            const bar = `${"■".repeat(fill)}${"･".repeat(width - fill)}`
            process.stderr.write(
              `\r${orange}${bar} ${percent.toString().padStart(3)}%${reset} ${muted}${event.current}/${event.total}${reset} `,
            )
          } else {
            process.stderr.write(`sqlite-migration:${percent}%${EOL}`)
          }
        },
      })
      if (tty) process.stderr.write("\n")
      if (tty) process.stderr.write("\x1b[?25h")
      else process.stderr.write(`sqlite-migration:done${EOL}`)
      UI.println(
        `Migration complete: ${stats.projects} projects, ${stats.sessions} sessions, ${stats.messages} messages`,
      )
      if (stats.errors.length > 0) {
        UI.println(`${stats.errors.length} errors occurred during migration`)
      }
    } catch (err) {
      if (tty) process.stderr.write("\x1b[?25h")
      UI.error(`Migration failed: ${errorMessage(err)}`)
      process.exit(1)
    } finally {
      sqlite.close()
    }
  },
})

/** Directory holding the pre-SQLite JSON store, next to the database file. */
function storageRoot() {
  return path.join(path.dirname(Database.getPath()), "storage")
}

function megabytes(bytes: number) {
  return `${(bytes / 1048576).toFixed(1)} MB`
}

type CensusReport = ReturnType<typeof measureCensus>

/** Read-only measurement behind both `census` and `cleanup`. */
function measureCensus(days: number) {
  const db = new BunDatabase(Database.getPath(), { readonly: true })
  try {
    const before = StorageMaintenance.cutoff(days)
    const census = StorageMaintenance.census(db, before)
    const legacy = StorageMaintenance.legacyStorage(storageRoot())
    const legacyBytes = legacy.reduce((total, item) => total + item.bytes, 0)
    return { days, census, legacy, legacyBytes }
  } finally {
    db.close()
  }
}

function printCensus(report: CensusReport) {
  const { census, legacy, legacyBytes, days } = report
  UI.println(`database: ${megabytes(census.dbBytes)} total, ${megabytes(census.liveBytes)} live, ${megabytes(census.dbBytes - census.liveBytes)} reclaimable by VACUUM`)
  UI.println(`window: older than ${days} days`)
  UI.println(
    `part (tool output only): ${census.totalParts} parts, ${megabytes(
      Object.values(census.byType).reduce((total, item) => total + item.chars, 0),
    )}`,
  )
  for (const [type, item] of Object.entries(census.byType).sort((a, b) => b[1].chars - a[1].chars)) {
    UI.println(`  ${type.padEnd(12)} ${String(item.parts).padStart(8)} parts ${megabytes(item.chars).padStart(12)}`)
  }
  UI.println(
    `session_message (whole rows): ${census.oldSessionMessages.rows} rows, ${megabytes(
      census.oldSessionMessages.chars,
    )}`,
  )
  UI.println(
    `message.summary (diff payload): ${census.oldSummaryPayload.rows} rows, ${megabytes(
      census.oldSummaryPayload.chars,
    )}`,
  )
  if (census.duplicateTables.length === 0) {
    UI.println("repair backups: none")
  } else {
    UI.println(`repair backups: ${census.duplicateTables.length}`)
    for (const table of census.duplicateTables) {
      UI.println(`  ${table.name}  ${table.rows} rows  ${megabytes(table.chars)}`)
    }
  }
  if (legacy.length === 0) {
    UI.println("migrated JSON storage: none")
  } else {
    UI.println(`migrated JSON storage (dead since the SQLite migration): ${megabytes(legacyBytes)}`)
    for (const item of legacy) {
      UI.println(`  ${item.name.padEnd(10)} ${String(item.files).padStart(7)} files ${megabytes(item.bytes)}`)
    }
  }
  UI.println("run `opencode db cleanup --apply` to reclaim the repair backups and migrated JSON storage")
}

const CensusCommand = cmd({
  command: "census",
  describe: "measure what a retention window would delete (read-only)",
  builder: (yargs: Argv) => {
    return yargs
      .option("days", {
        type: "number",
        default: 30,
        describe: "retention window to measure",
      })
      .option("json", {
        type: "boolean",
        default: false,
        describe: "machine-readable output",
      })
  },
  handler: (args: { days: number; json: boolean }) => {
    const report = measureCensus(args.days)
    if (args.json) {
      console.log(JSON.stringify(report, null, 2))
      return
    }
    printCensus(report)
  },
})

const CleanupCommand = cmd({
  command: "cleanup",
  describe: "remove migrated JSON storage, repair backups and oversized summaries (dry run unless --apply)",
  builder: (yargs: Argv) => {
    return yargs
      .option("apply", {
        type: "boolean",
        default: false,
        describe: "actually delete; without it the command only measures",
      })
      .option("summaries-older-than", {
        type: "number",
        describe: "strip the $.summary diff payload from messages older than N days",
      })
      .option("session-messages-older-than", {
        type: "number",
        describe: "purge the v2 session_message log older than N days (v1 transcript kept)",
      })
      .option("vacuum", {
        type: "boolean",
        default: false,
        describe: "VACUUM afterwards so the freed pages leave the file (needs no other writer)",
      })
  },
  handler: (args: {
    apply: boolean
    "summaries-older-than"?: number
    "session-messages-older-than"?: number
    vacuum: boolean
  }) => {
    const days = args["summaries-older-than"]
    const sessionDays = args["session-messages-older-than"]
    const db = new BunDatabase(Database.getPath())
    try {
      const legacy = StorageMaintenance.purgeLegacyStorage(storageRoot(), { apply: args.apply })
      const tables = StorageMaintenance.dropDuplicateTables(db, { apply: args.apply })

      if (sessionDays === undefined) {
        UI.println("v2 session log: not requested (pass --session-messages-older-than <days>)")
      } else {
        const before = StorageMaintenance.cutoff(sessionDays)
        const measured = StorageMaintenance.census(db, before).oldSessionMessages
        const ok = args.apply ? StorageMaintenance.purgeOldSessionMessages(db, before) : false
        UI.println(
          `v2 session log older than ${sessionDays} days: ${measured.rows} rows, ${megabytes(measured.chars)} — ${
            args.apply ? (ok ? "purged (v1 transcript kept)" : "FAILED (database busy)") : "dry run"
          }`,
        )
      }

      if (days === undefined) {
        UI.println("summaries: not requested (pass --summaries-older-than <days>)")
      } else {
        const before = StorageMaintenance.cutoff(days)
        const measured = StorageMaintenance.census(db, before).oldSummaryPayload
        const ok = args.apply ? StorageMaintenance.trimOldSummaries(db, before) : false
        UI.println(
          `summaries older than ${days} days: ${measured.rows} rows, ${megabytes(measured.chars)} — ${
            args.apply ? (ok ? "trimmed" : "FAILED (database busy)") : "dry run"
          }`,
        )
      }

      if (legacy.removed.length === 0) {
        UI.println("migrated JSON storage: none")
      } else {
        UI.println(
          `migrated JSON storage: ${legacy.removed.length} dirs, ${megabytes(legacy.bytes)} — ${
            args.apply ? "removed" : "dry run"
          }`,
        )
        for (const item of legacy.removed) {
          UI.println(`  ${item.name.padEnd(10)} ${String(item.files).padStart(7)} files ${megabytes(item.bytes)}`)
        }
      }

      if (tables.length === 0) {
        UI.println("repair backups: none")
      } else {
        UI.println(`repair backups: ${tables.length} tables — ${args.apply ? "dropped" : "dry run (pass --apply)"}`)
        for (const table of tables) {
          UI.println(`  ${table.name}  ${table.rows} rows  ${megabytes(table.chars)}`)
        }
      }
    } finally {
      db.close()
    }

    if (!args.apply) {
      UI.println("dry run: nothing was deleted")
      return
    }
    if (args.vacuum) {
      const started = Date.now()
      const vac = new BunDatabase(Database.getPath())
      try {
        vac.exec("VACUUM")
        UI.println(`vacuum: done in ${Date.now() - started} ms`)
      } catch (err) {
        UI.error(`vacuum failed (another process may hold the database): ${errorMessage(err)}`)
      } finally {
        vac.close()
      }
    } else {
      UI.println("deleted rows are still inside the file — rerun with --vacuum to reclaim them")
    }
  },
})

export const DbCommand = cmd({
  command: "db",
  describe: "database tools",
  builder: (yargs: Argv) => {
    return yargs
      .command(QueryCommand)
      .command(PathCommand)
      .command(MigrateCommand)
      .command(CensusCommand)
      .command(CleanupCommand)
      .demandCommand()
  },
  handler: () => {},
})
