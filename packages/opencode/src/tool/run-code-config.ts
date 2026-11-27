/**
 * Code mode — config resolution (NORME-01/08).
 *
 * Activation is explicit and additive: `experimental.code_mode` or the
 * `OPENCODE_CODE_MODE` environment flag. There is no implicit activation through
 * `OPENCODE_EXPERIMENTAL` (NORME-01).
 */
export type CodeModeMode = "additive" | "exclusive"
export type CodeModeConfig =
  | boolean
  | { enabled?: boolean; mode?: CodeModeMode; timeout_ms?: number; max_tool_calls?: number }

export function codeModeEnabled(input: { flag?: boolean; config?: CodeModeConfig }): boolean {
  if (input.flag === true) return true
  if (input.config === true) return true
  return input.config !== undefined && typeof input.config === "object" && input.config.enabled === true
}

/**
 * Exposure mode (NORME-03). Additive is the default and the flag's only mode;
 * `exclusive` keeps the model on run_code + question/task while the bridge still
 * reaches the whole authorized catalogue.
 */
export function codeModeMode(config?: CodeModeConfig): CodeModeMode {
  if (!config || typeof config !== "object") return "additive"
  return config.mode === "exclusive" ? "exclusive" : "additive"
}

/**
 * True when the catalogue must be reduced to run_code + question/task. Requires
 * both the opt-in and a visible run_code: without it the filter would empty the
 * catalogue (eval mode, agent disabling), so callers fall back to additive.
 */
export function codeModeExclusive(input: {
  flag?: boolean
  config?: CodeModeConfig
  runCodeVisible: boolean
}): boolean {
  if (!input.runCodeVisible) return false
  if (!codeModeEnabled({ flag: input.flag, config: input.config })) return false
  return codeModeMode(input.config) === "exclusive"
}

/** Tuning only; `resolveLimits` clamps every value and supplies the defaults. */
export function codeModeLimits(config?: CodeModeConfig): { timeout_ms?: number; max_tool_calls?: number } {
  if (!config || typeof config !== "object") return {}
  return { timeout_ms: config.timeout_ms, max_tool_calls: config.max_tool_calls }
}
