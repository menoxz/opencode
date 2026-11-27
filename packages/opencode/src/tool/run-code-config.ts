/**
 * Code mode — config resolution (NORME-01/08).
 *
 * Activation is explicit and additive: `experimental.code_mode` or the
 * `OPENCODE_CODE_MODE` environment flag. There is no implicit activation through
 * `OPENCODE_EXPERIMENTAL` (NORME-01).
 */
export type CodeModeConfig = boolean | { enabled?: boolean; timeout_ms?: number; max_tool_calls?: number }

export function codeModeEnabled(input: { flag?: boolean; config?: CodeModeConfig }): boolean {
  if (input.flag === true) return true
  if (input.config === true) return true
  return input.config !== undefined && typeof input.config === "object" && input.config.enabled === true
}

/** Tuning only; `resolveLimits` clamps every value and supplies the defaults. */
export function codeModeLimits(config?: CodeModeConfig): { timeout_ms?: number; max_tool_calls?: number } {
  if (!config || typeof config !== "object") return {}
  return { timeout_ms: config.timeout_ms, max_tool_calls: config.max_tool_calls }
}
