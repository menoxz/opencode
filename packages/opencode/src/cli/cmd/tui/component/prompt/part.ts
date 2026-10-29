import { PartID } from "@/session/schema"
import type { PromptInfo } from "./history"

type Item = PromptInfo["parts"][number]

export function strip(part: Item & { id: string; messageID: string; sessionID: string }): Item {
  const { id: _id, messageID: _messageID, sessionID: _sessionID, ...rest } = part
  return rest
}

export function assign(part: Item): Item & { id: PartID } {
  return {
    ...part,
    id: PartID.ascending(),
  }
}

export function expandPastedTextPlaceholders(text: string, parts: PromptInfo["parts"]) {
  return parts.reduce((result, part) => {
    if (part.type !== "text" || !part.source?.text) return result
    return result.replace(part.source.text.value, part.text)
  }, text)
}

/**
 * The size above which a pasted text collapses into a `[Pasted N lines]` badge.
 *
 * Deliberately far above what a person pastes on purpose, because a collapsed paste is **not
 * in the input buffer**: the buffer holds the badge, the text lives in a part keyed by it. Such
 * a paste cannot be corrected in place at all — only deleted and pasted again. Summarising a
 * four-line paste therefore bought a tidy box by taking away the edit.
 *
 * These bounds are about the editor, not taste: below them the whole paste stays in the buffer
 * and scrolls in the prompt box like any other text. Above them, inserting tens of thousands of
 * lines in one go is what makes the box unusable, and the badge becomes the lesser evil.
 */
export const PASTE_SUMMARY_MIN_LINES = 400
export const PASTE_SUMMARY_MIN_CHARS = 40_000

/**
 * The badge to store a pasted text under, or `undefined` to insert it inline (therefore
 * editable). `enabled` is the user's own switch (`app.toggle.paste_summary` or
 * `experimental.disable_paste_summary`) and always wins: turned off, nothing ever collapses.
 */
export function pasteSummaryBadge(
  text: string,
  enabled: boolean,
  thresholds = { lines: PASTE_SUMMARY_MIN_LINES, chars: PASTE_SUMMARY_MIN_CHARS },
) {
  if (!enabled) return undefined
  const lineCount = (text.match(/\n/g)?.length ?? 0) + 1
  if (lineCount < thresholds.lines && text.length < thresholds.chars) return undefined
  return `[Pasted ${lineCount} lines]`
}
