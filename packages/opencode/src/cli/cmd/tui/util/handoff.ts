/**
 * Handoff text: everything needed to continue a piece of work in a fresh session, without replaying
 * the history.
 *
 * Measured on 2026-11-16 over two real sessions: 1 179 and 2 382 parts (3.23 and 5.00 MB) after a
 * few hours; assembling the context over those volumes blocks the harness main thread (steps from
 * 8 to 161 s, one of them a `web-browser_take_screenshot` that never returned) and leaves turns
 * unfinished (5 assistant messages left open, the oldest 5 h 30 old). A handoff therefore does
 * **not** carry the history: it carries the goal, the last state, the files touched, the last step's
 * tools and the open todos.
 *
 * Pure and bounded: everything is clipped to `limit` characters, so the new session starts with a
 * few kilobytes of context instead of several megabytes. Every string produced here is English: it
 * lands in a prompt and in the UI, which are English.
 */

export type HandoffTool = {
  tool: string
  status: string
  output?: string
}

export type HandoffFile = {
  file?: string
  additions: number
  deletions: number
}

export type HandoffTodo = {
  content: string
  status: string
}

export type HandoffInput = {
  sourceID: string
  sourceTitle?: string
  directory?: string
  goal?: string
  lastUser?: string
  lastAssistant?: string
  tools?: HandoffTool[]
  files?: HandoffFile[]
  todos?: HandoffTodo[]
  /** Total budget of the produced text, in characters. */
  limit?: number
}

const DEFAULT_LIMIT = 8_000
const USER_CHARS = 1_500
const ASSISTANT_CHARS = 3_000
const TOOL_OUTPUT_CHARS = 240
const MAX_TOOLS = 8
const MAX_FILES = 12
const MAX_TODOS = 12

function clip(value: string | undefined, max: number): string {
  if (!value) return ""
  const text = value.replace(/\r\n?/g, "\n").trim()
  if (text.length <= max) return text
  return `${text.slice(0, max).trimEnd()}\n…[truncated]`
}

function section(title: string, body: string): string {
  const trimmed = body.trim()
  return trimmed ? `## ${title}\n${trimmed}` : ""
}

function toolState(status: string): string {
  switch (status) {
    case "completed":
      return "completed"
    case "running":
    case "pending":
      return "interrupted (never returned)"
    default:
      return status
  }
}

export function buildHandoff(input: HandoffInput): string {
  const limit = input.limit && input.limit > 0 ? input.limit : DEFAULT_LIMIT
  const origin = [`Source session: ${input.sourceID}`]
  if (input.sourceTitle) origin.push(`Title: "${input.sourceTitle}"`)
  if (input.directory) origin.push(`Project: ${input.directory}`)

  const tools = (input.tools ?? []).slice(0, MAX_TOOLS).map((tool) => {
    const rendered = tool.output ? ` — ${clip(tool.output, TOOL_OUTPUT_CHARS).replace(/\n/g, " ")}` : ""
    return `- ${tool.tool} (${toolState(tool.status)})${rendered}`
  })

  const files = (input.files ?? [])
    .slice(0, MAX_FILES)
    .filter((file) => file.file)
    .map((file) => `- ${file.file} (+${file.additions}/-${file.deletions})`)

  const todos = (input.todos ?? [])
    .slice(0, MAX_TODOS)
    .map((todo) => `- [${todo.status === "completed" ? "x" : " "}] ${clip(todo.content, 160)}`)

  const blocks = [
    "# Session handoff",
    origin.join("\n"),
    section("Goal", clip(input.goal, 600)),
    section("Last operator request", clip(input.lastUser, USER_CHARS)),
    section("Last working state", clip(input.lastAssistant, ASSISTANT_CHARS)),
    section("Files touched in the last turn", files.join("\n")),
    section("Last step tools", tools.join("\n")),
    section("Open todos", todos.join("\n")),
    section(
      "How to continue",
      [
        "You are resuming this work in a fresh session, deliberately without the full history.",
        "Before acting, check the real state of the files (git status, a targeted read): the last turn may have been interrupted.",
        "Resume at the first unfinished item without redoing the steps already done.",
        "If something is missing, ask for it instead of assuming.",
      ].join("\n"),
    ),
  ]

  const text = blocks.filter(Boolean).join("\n\n")
  if (text.length <= limit) return text
  return `${text.slice(0, limit).trimEnd()}\n…[handoff truncated to ${limit} characters]`
}
