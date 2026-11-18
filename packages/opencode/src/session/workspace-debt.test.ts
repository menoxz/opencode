import { describe, expect, test } from "bun:test"
import { attributeDebt, looksLikePath, modifiedSince, parseStatus } from "./workspace-debt"

describe("parseStatus", () => {
  test("reads modified, untracked and renamed entries", () => {
    const output = [" M src/a.ts", "?? src/new.ts", "R  src/old.ts -> src/moved.ts", ""].join("\n")
    expect(parseStatus(output)).toEqual([
      { code: "M", filepath: "src/a.ts" },
      { code: "??", filepath: "src/new.ts" },
      { code: "R", filepath: "src/moved.ts" },
    ])
  })

  test("ignores blank and truncated lines", () => {
    expect(parseStatus("\n\n M ok.ts\n")).toEqual([{ code: "M", filepath: "ok.ts" }])
  })

  test("a quoted path is unquoted", () => {
    expect(parseStatus(' M "src/with space.ts"')[0]?.filepath).toBe("src/with space.ts")
  })
})

describe("modifiedSince", () => {
  const entries = [
    { code: "M", filepath: "src/tool/shell-writes.ts" },
    { code: "M", filepath: "does/not/exist.ts" },
  ]

  test("keeps everything when no start time is known", () => {
    expect(modifiedSince(entries, 0)).toHaveLength(2)
  })

  test("keeps files touched after the start and drops the ones it cannot date", () => {
    const fresh = modifiedSince(entries, 1)
    expect(fresh.map((entry) => entry.filepath)).toEqual(["src/tool/shell-writes.ts"])
    expect(modifiedSince(entries, Date.now() + 60_000)).toEqual([])
  })
})

/**
 * The two false positives measured on a real session: a bare count and a `key=value` argument were
 * charged as files, so the closure gate demanded a proof naming a path that does not exist.
 */
describe("looksLikePath", () => {
  test("rejects the fragments a command line is full of", () => {
    expect(looksLikePath("316")).toBe(false)
    expect(looksLikePath("bpmn_validation_status=valid")).toBe(false)
    expect(looksLikePath("-Path")).toBe(false)
    expect(looksLikePath("https://example.test/a")).toBe(false)
    expect(looksLikePath("   ")).toBe(false)
  })

  test("accepts a path, with or without a separator", () => {
    expect(looksLikePath("src/tool/shell-writes.ts")).toBe(true)
    expect(looksLikePath("C:\\w\\a.json")).toBe(true)
    expect(looksLikePath("report.md")).toBe(true)
    expect(looksLikePath("../out.txt")).toBe(true)
  })
})

/**
 * The observation says a file changed, never who changed it. The failing case this covers: a
 * harness supervisor writing `mcp-servers/shared/supervisor-state-*.json` inside the project.
 */
describe("attributeDebt", () => {
  const supervisor = { code: "??", filepath: "mcp-servers/shared/supervisor-state-1.json" }

  test("an untracked file nobody in the transcript named is not debt", () => {
    const { charged, unattributed } = attributeDebt(["src/a.ts"], [supervisor])
    expect(charged).toEqual([])
    expect(unattributed).toEqual([supervisor])
  })

  test("a tracked edit is debt whoever wrote it", () => {
    const tracked = { code: "M", filepath: "src/session/session.ts" }
    expect(attributeDebt([], [tracked]).charged).toEqual([tracked])
  })

  test("an untracked file is charged when the session named it or its directory", () => {
    const made = { code: "??", filepath: "out/report.md" }
    expect(attributeDebt(["out/report.md"], [made]).charged).toEqual([made])
    expect(attributeDebt(["out"], [made]).charged).toEqual([made])
    expect(attributeDebt(["out\\"], [made]).charged).toEqual([made])
    expect(attributeDebt(["other"], [made]).unattributed).toEqual([made])
  })

  test("a fragment in the declared set cannot cover a file", () => {
    const made = { code: "??", filepath: "out/report.md" }
    expect(attributeDebt(["316"], [made]).unattributed).toEqual([made])
  })
})

describe("jetons qui ne sont pas des chemins", () => {
  test("la syntaxe shell, une liste ou un ~ non étendu ne sont pas des fichiers", () => {
    expect(looksLikePath('"$env:TEMP\\tc.log"')).toBe(false)
    expect(looksLikePath("$env:TEMP\\tc.log")).toBe(false)
    expect(looksLikePath("a.ts,b.ts,c.ts")).toBe(false)
    expect(looksLikePath("~/.config/x.json")).toBe(false)
    expect(looksLikePath("src/dossier/")).toBe(false)
  })

  test("un vrai chemin relatif reste un chemin", () => {
    expect(looksLikePath("src/tool/shell-writes.ts")).toBe(true)
  })
})
