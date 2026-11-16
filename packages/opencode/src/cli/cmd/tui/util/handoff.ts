/**
 * Handoff text: everything needed to continue a piece of work in a fresh session, without replaying
 * the history.
 *
 * Measured on 2026-11-16 over two real sessions: 1 179 and 2 382 parts (3.23 and 5.00 MB) after a
 * few hours; assembling the context over those volumes blocks the harness main thread (steps from
 * 8 to 161 s) and leaves turns unfinished (5 assistant messages left open, the oldest 5 h 30 old).
 * A handoff therefore does **not** carry the history: it carries the goal, the last state, the files
 * touched, the last step's tools and the open todos.
 *
 * Budgets are sized on the real data, not guessed: the longest final assistant text measured on
 * those sessions is 17 838 characters, so 20 000 keeps it whole; the previous 3 000 cut it
 * mid-sentence and lost the « In Progress » block that is exactly what a resumption needs. The
 * document stays bounded to a few tens of kilobytes (≈10k tokens) instead of several megabytes.
 *
 * Two clipping rules, because a head and a tail do not carry the same information:
 *  - head sections (goal, operator request, file list) keep the beginning;
 *  - the last working state keeps its **end** — the most recent statements — with an explicit
 *    "characters omitted" marker, because the tail is where the current step is described.
 * Cuts land on a line boundary so a markdown block or a shell command is never split in half.
 *
 * Every string produced here is English: it lands in a prompt and in the UI, which are English.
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

const DEFAULT_LIMIT = 40_000
const USER_CHARS = 6_000
const ASSISTANT_CHARS = 20_000
const TOOL_OUTPUT_CHARS = 400
const MAX_TOOLS = 12
const MAX_FILES = 20
const MAX_TODOS = 20
// Floors used when the document must be squeezed to respect `limit`.
const FLOOR = { user: 600, assistant: 800, tool: 120, tools: 3, files: 4 }

type Budget = {
  user: number
  assistant: number
  tool: number
  tools: number
  files: number
}

const normalise = (value: string) => value.replace(/\r\n?/g, "\n").trim()

/** Keeps the beginning, cutting on a line boundary when one is available near the limit. */
function clipHead(value: string | undefined, max: number): string {
  if (!value) return ""
  const text = normalise(value)
  if (text.length <= max) return text
  let cut = text.slice(0, max)
  const newline = cut.lastIndexOf("\n")
  if (newline > max * 0.4) cut = cut.slice(0, newline)
  return `${cut.trimEnd()}\n…[truncated]`
}

/**
 * Keeps the **end** — the most recent statements of a step — with an explicit marker, so a reader
 * knows something was dropped and where.
 */
function clipTail(value: string | undefined, max: number): string {
  if (!value) return ""
  const text = normalise(value)
  if (text.length <= max) return text
  const omitted = text.length - max
  let slice = text.slice(text.length - max)
  const newline = slice.indexOf("\n")
  if (newline >= 0 && newline < max * 0.6) slice = slice.slice(newline + 1)
  return `…[${omitted} characters omitted]\n${slice}`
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

const HOW_TO_CONTINUE = [
  "You are resuming this work in a fresh session, deliberately without the full history.",
  "Before acting, check the real state of the files (git status, a targeted read): the last turn may have been interrupted.",
  "Resume at the first unfinished item without redoing the steps already done.",
  "If something is missing, ask for it instead of assuming.",
].join("\n")

function render(input: HandoffInput, budget: Budget): string {
  const origin = [`Source session: ${input.sourceID}`]
  if (input.sourceTitle) origin.push(`Title: "${input.sourceTitle}"`)
  if (input.directory) origin.push(`Project: ${input.directory}`)

  // The last step's most recent calls are the ones that matter: when a step has more calls than
  // the budget, keep the tail of the list, not its head.
  const tools = (input.tools ?? [])
    .slice(-budget.tools)
    .map((tool) => {
      const rendered = tool.output ? ` — ${clipHead(tool.output, budget.tool).replace(/\n/g, " ")}` : ""
      return `- ${tool.tool} (${toolState(tool.status)})${rendered}`
    })

  const files = (input.files ?? [])
    .slice(0, budget.files)
    .filter((file) => file.file)
    .map((file) => `- ${file.file} (+${file.additions}/-${file.deletions})`)

  const todos = (input.todos ?? [])
    .slice(0, MAX_TODOS)
    .map((todo) => `- [${todo.status === "completed" ? "x" : " "}] ${clipHead(todo.content, 160)}`)

  const blocks = [
    "# Session handoff",
    origin.join("\n"),
    section("Goal", clipHead(input.goal, 600)),
    section("Last operator request", clipHead(input.lastUser, budget.user)),
    section("Last working state", clipTail(input.lastAssistant, budget.assistant)),
    section("Files touched in the last turn", files.join("\n")),
    section("Last step tools", tools.join("\n")),
    section("Open todos", todos.join("\n")),
    section(
      "How to continue",
      HOW_TO_CONTINUE,
    ),
  ]

  return blocks.filter(Boolean).join("\n\n")
}

export function buildHandoff(input: HandoffInput): string {
  const limit = input.limit && input.limit > 0 ? input.limit : DEFAULT_LIMIT
  const budget: Budget = {
    user: USER_CHARS,
    assistant: ASSISTANT_CHARS,
    tool: TOOL_OUTPUT_CHARS,
    tools: MAX_TOOLS,
    files: MAX_FILES,
  }

  let text = render(input, budget)
  // Squeeze the elastic sections half at a time rather than truncating the whole document from the
  // top: the goal, the request and "How to continue" must survive a tight budget.
  for (let round = 0; round < 8 && text.length > limit; round++) {
    budget.user = Math.max(FLOOR.user, Math.floor(budget.user / 2))
    budget.assistant = Math.max(FLOOR.assistant, Math.floor(budget.assistant / 2))
    budget.tool = Math.max(FLOOR.tool, Math.floor(budget.tool / 2))
    budget.tools = Math.max(FLOOR.tools, Math.floor(budget.tools / 2))
    budget.files = Math.max(FLOOR.files, Math.floor(budget.files / 2))
    text = render(input, budget)
  }

  if (text.length <= limit) return text
  // Last resort: cut from the top, but never lose the instruction block — a handoff without it is
  // a raw dump, and the whole point is that the resuming agent knows what to do with that dump.
  const howto = section("How to continue", HOW_TO_CONTINUE)
  const marker = `…[handoff truncated to ${limit} characters]`
  if (limit > howto.length + marker.length + 40) {
    const head = text.slice(0, limit - howto.length - marker.length - 8).trimEnd()
    return `${head}\n${marker}\n\n${howto}`
  }
  return `${text.slice(0, limit).trimEnd()}\n${marker}`
}
