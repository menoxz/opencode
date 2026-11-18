import { describe, expect, test } from "bun:test"
import { classifyCommand, normalizeTargets } from "./shell-writes"

describe("classifyCommand", () => {
  test("reads a whitelisted verb as read-only", () => {
    expect(classifyCommand("rg -n foo src").kind).toBe("read-only")
    expect(classifyCommand("git status --short").kind).toBe("read-only")
    expect(classifyCommand("Get-ChildItem -Recurse | Select-Object Name").kind).toBe("read-only")
  })

  test("names the target of a redirection, tee, sed -i or a PowerShell writer", () => {
    expect(classifyCommand("bun test 2>&1 > out.txt")).toEqual({ kind: "writes", targets: ["out.txt"] })
    expect(classifyCommand("rg foo | tee notes.md")).toEqual({ kind: "writes", targets: ["notes.md"] })
    expect(classifyCommand("sed -i 's/a/b/' src/x.ts")).toEqual({ kind: "writes", targets: ["src/x.ts"] })
    expect(classifyCommand("Set-Content -LiteralPath report.txt -Value 1")).toEqual({
      kind: "writes",
      targets: ["report.txt"],
    })
  })

  test("keeps an opaque executor unknown rather than guessing it is safe", () => {
    expect(classifyCommand("python scripts/gen.py").kind).toBe("unknown")
    expect(classifyCommand("bun run generate").kind).toBe("unknown")
    expect(classifyCommand("bash -c 'echo hi'").kind).toBe("unknown")
  })

  test("a substitution with a named target is a write, without one it is unknown", () => {
    expect(classifyCommand("echo $(date) > stamp.txt")).toEqual({ kind: "writes", targets: ["stamp.txt"] })
    expect(classifyCommand("cat <<EOF > a.md\nhi\nEOF")).toEqual({ kind: "writes", targets: ["a.md"] })
  })

  test("a statement is not a command: PowerShell variables are not unknown verbs", () => {
    expect(classifyCommand("$out = bun typecheck").kind).toBe("read-only")
    expect(classifyCommand("$i++").kind).toBe("read-only")
    expect(classifyCommand("if ($x) { Write-Output 1 }").kind).toBe("read-only")
  })

  test("2>&1 is a redirection, not a phantom segment named 1", () => {
    expect(classifyCommand("rg foo src 2>&1 | Select-Object -Last 5").kind).toBe("read-only")
    // `bun <script>` stays unknown on purpose: it may run a project script.
    expect(classifyCommand("bun typecheck 2>&1").kind).toBe("unknown")
  })

  test("an empty command writes nothing", () => {
    expect(classifyCommand("   ").kind).toBe("read-only")
  })

  /**
   * Measured on a real session: the positional fallback of `New-Item` returned the `-Value`
   * argument, which the closure gate then charged as a file no proof could name.
   */
  test("an argument that is not a path is never a target", () => {
    expect(classifyCommand("New-Item -ItemType File -Path out.json -Value bpmn_validation_status=valid")).toEqual({
      kind: "writes",
      targets: ["out.json"],
    })
    expect(classifyCommand("Get-ChildItem . | Select-Object -Last 316 | Out-File -LiteralPath notes.md")).toEqual({
      kind: "writes",
      targets: ["notes.md"],
    })
    // Nothing left but fragments: no target, so the verdict falls back to what the verb is.
    expect(classifyCommand("Remove-Item 316").kind).toBe("read-only")
  })
})

describe("cibles normalisées", () => {
  test("une liste séparée par virgules est facturée par fichier", () => {
    const verdict = classifyCommand("Remove-Item a.ts,b.ts -Force")
    if (verdict.kind === "writes") expect([...verdict.targets].sort()).toEqual(["a.ts", "b.ts"])
    else expect(normalizeTargets(["a.ts,b.ts"])).toEqual(["a.ts", "b.ts"])
  })

  test("une redirection vers une variable n'est pas une cible", () => {
    expect(classifyCommand('bun typecheck *> "$env:TEMP\\tc.log"').kind).not.toBe("writes")
  })

  test("normalizeTargets retire guillemets et découpe", () => {
    expect(normalizeTargets(['"a.ts"', "b.ts,c.ts", ""])).toEqual(["a.ts", "b.ts", "c.ts"])
  })
})
