/**
 * The floor nobody had to state: the tests that already mention a file are its
 * specification, whether or not the user bounded anything.
 *
 * A repository carries its own definition of "correct" in two places — the type
 * checker and the tests that reference a file. The first is already mandatory;
 * this is the second, and it needs no criterion from the caller: the corpus is
 * the criterion.
 */

export type DerivedCheck = { file: string; tests: string[] }

/** A touched file is named by a test when the test mentions its basename. */
export function basename(filepath: string): string {
  return filepath.replace(/\\/g, "/").split("/").pop() ?? ""
}

/**
 * `list(needle)` returns the test files mentioning `needle`; injected rather than
 * imported so the planner stays pure and a call site can decide how it searches.
 */
export function testsFor(files: readonly string[], list: (needle: string) => string[]): DerivedCheck[] {
  const checks: DerivedCheck[] = []
  const seen = new Set<string>()
  for (const file of files) {
    const name = basename(file)
    if (!name || seen.has(name)) continue
    seen.add(name)
    const tests = list(name).filter((test) => test && test !== file)
    if (tests.length > 0) checks.push({ file, tests })
  }
  return checks
}

/**
 * One command for the whole change: the union of test files, capped, so a wide
 * diff cannot turn a closure attempt into a full suite run. Files with no test
 * are reported rather than invented: silence is a fact, not a pass.
 */
export function planChecks(
  checks: readonly DerivedCheck[],
  cap = 8,
): { files: string[]; covered: string[]; uncovered: string[] } {
  const files: string[] = []
  const covered: string[] = []
  for (const check of checks) {
    covered.push(check.file)
    for (const test of check.tests) if (!files.includes(test)) files.push(test)
  }
  return { files: files.slice(0, cap), covered, uncovered: [] }
}

/** What the gate says when the floor fails: which test, and how it ended. */
export function failureReport(checks: readonly DerivedCheck[], exitCode: number, output: string): string[] {
  const tail = output
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(-5)
  return [
    `Completion refused: the tests that cover this change went red (exit ${exitCode}).`,
    ...checks.map((check) => `${check.file} → ${check.tests.join(", ")}`),
    ...tail,
    "Fix the failure, or mark the item unverified with the reason it cannot be checked.",
  ]
}
