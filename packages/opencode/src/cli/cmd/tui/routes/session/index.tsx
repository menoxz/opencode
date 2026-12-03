import {
  batch,
  createContext,
  createEffect,
  createMemo,
  createSignal,
  For,
  Match,
  on,
  onCleanup,
  onMount,
  Show,
  Switch,
  untrack,
  useContext,
} from "solid-js"
import { Dynamic } from "solid-js/web"
import path from "path"
import { useRoute, useRouteData } from "@tui/context/route"
import { useProject } from "@tui/context/project"
import { useSync } from "@tui/context/sync"
import { sessionDirectory } from "@tui/context/session-directory"
import { useEvent } from "@tui/context/event"
import { needsStreamRefresh } from "@tui/util/stream-render"
import { SplitBorder } from "@tui/component/border"
import { DeliveryBadge } from "@tui/component/delivery-badge"
import { Spinner } from "@tui/component/spinner"
import { InspectBatchTree } from "@tui/component/inspect-batch-tree"
import { CompactionDisclosure, CompactionPending } from "@tui/component/compaction-summary"
import { generateSubtleSyntax, selectedForeground, useTheme } from "@tui/context/theme"
import { BoxRenderable, ScrollBoxRenderable, addDefaultParsers, TextAttributes, RGBA } from "@opentui/core"
import { Prompt, type PromptRef } from "@tui/component/prompt"
import type {
  AssistantMessage,
  Part,
  Provider,
  ToolPart,
  UserMessage,
  TextPart,
  ReasoningPart,
} from "@opencode-ai/sdk/v2"
import { useLocal } from "@tui/context/local"
import { Locale } from "@/util/locale"
import { isDeliveredSteer, queuedUserStatus, turnAnswered, visibleFromID } from "./pending-turn"
import type { Tool } from "@/tool/tool"
import type { ReadTool } from "@/tool/read"
import type { WriteTool } from "@/tool/write"
import { ShellTool } from "@/tool/shell"
import { ShellID } from "@/tool/shell/id"
import type { GlobTool } from "@/tool/glob"
import { TodoWriteTool } from "@/tool/todo"
import type { GrepTool } from "@/tool/grep"
import type { EditTool } from "@/tool/edit"
import type { ApplyPatchTool } from "@/tool/apply_patch"
import type { WebFetchTool } from "@/tool/webfetch"
import { webSearchProviderLabel, type WebSearchTool } from "@/tool/websearch"
import type { TaskTool } from "@/tool/task"
import type { QuestionTool } from "@/tool/question"
import type { SkillTool } from "@/tool/skill"
import { useRenderer, useTerminalDimensions, type JSX } from "@opentui/solid"
import { useAnimationFrame } from "../../util/animation-clock"
import { useSDK } from "@tui/context/sdk"
import { useEditorContext } from "@tui/context/editor"
import { useDialog } from "../../ui/dialog"
import { TodoItem } from "../../component/todo-item"
import { DialogMessage } from "./dialog-message"
import type { PromptInfo } from "../../component/prompt/history"
import { DialogConfirm } from "@tui/ui/dialog-confirm"
import { DialogTimeline } from "./dialog-timeline"
import { DialogForkFromTimeline } from "./dialog-fork-from-timeline"
import { DialogGoalEdit } from "./dialog-goal-edit"
import { DialogSessionRename } from "../../component/dialog-session-rename"
import { Sidebar } from "./sidebar"
import { SessionNavBar } from "./session-nav-bar"
import {
  NAV_WIDTH,
  initialSelection,
  moveSelectionRows,
  navActivity,
  navVisible,
  type NavSession,
  type NavVisibility,
  filterNavSessions,
  navListHeight,
  navRows,
  navSelection,
  removableDirectories,
  selectionSessionID,
  toggleCollapsed,
  revealLess,
  revealMore,
  usedDirectories,
  removableDirKey,
} from "./session-nav"
import { openSessionFolder } from "../../component/dialog-directory-select"
import { SubagentBar } from "./subagent-bar.tsx"
import { SubagentFooter } from "./subagent-footer.tsx"
import { taskFollowUp, taskFollowUpIcon, taskFollowUpText } from "./task-followup"
import { LANGUAGE_EXTENSIONS } from "@/lsp/language"
import parsers from "../../../../../../parsers-config.ts"
import * as Clipboard from "../../util/clipboard"
import { errorMessage } from "@/util/error"
import { Toast, useToast } from "../../ui/toast"
import { useKV } from "../../context/kv.tsx"
import * as Editor from "../../util/editor"
import stripAnsi from "strip-ansi"
import { usePromptRef } from "../../context/prompt"
import { sessionPanel } from "../../context/panel"
import { useExit } from "../../context/exit"
import { Filesystem } from "@/util/filesystem"
import { PermissionPrompt } from "./permission"
import { QuestionPrompt } from "./question"
import { DialogExportOptions } from "../../ui/dialog-export-options"
import * as Model from "../../util/model"
import { formatTranscript } from "../../util/transcript"
import { UI } from "@/cli/ui.ts"
import { useTuiConfig } from "../../context/tui-config"
import { nextThinkingMode, reasoningSummary, useThinkingMode, type ThinkingMode } from "../../context/thinking"
import { getScrollAcceleration } from "../../util/scroll"
import { collapseToolOutput, collapseToolOutputTail } from "../../util/collapse-tool-output"
import { instructionSources, instructionsHeading, instructionsInjecting } from "../../util/instructions-injection"
import { GUARD_ICON, guardFirings, guardLine, guardsHeading } from "../../util/guard-injection"
import { isHiddenTool } from "../../util/hidden-tools"
import { TuiPluginRuntime } from "@/cli/cmd/tui/plugin/runtime"
import { DialogRetryAction } from "../../component/dialog-retry-action"
import { SessionRetry } from "@/session/retry"
import { getRevertDiffFiles } from "../../util/revert-diff"
import { OPENCODE_BASE_MODE, useBindings, useCommandShortcut, useOpencodeKeymap } from "../../keymap"
import { PathFormatterProvider, usePathFormatter } from "../../context/path-format"
import {
  buildGoalEditTemplate,
  MINIMAL_DOD_ITEM,
  normalizeGoalList,
  parseGoalEditInput,
  serializeGoalStateCompressed,
} from "./goal-edit-parser"

addDefaultParsers(parsers.parsers)

const GO_UPSELL_FREE_TIER_LAST_SEEN_AT = "go_upsell_last_seen_at"
const GO_UPSELL_FREE_TIER_DONT_SHOW = "go_upsell_dont_show"
const GO_UPSELL_ACCOUNT_RATE_LIMIT_LAST_SEEN_AT = "go_upsell_account_rate_limit_last_seen_at"
const GO_UPSELL_ACCOUNT_RATE_LIMIT_DONT_SHOW = "go_upsell_account_rate_limit_dont_show"
const GO_UPSELL_WINDOW = 86_400_000 // 24 hrs
const GO_UPSELL_PROVIDERS = new Set(["opencode", "opencode-go"])

function goUpsellKeys(action: SessionRetry.Retryable["action"]) {
  if (!action) return
  if (!GO_UPSELL_PROVIDERS.has(action.provider)) return
  if (action.reason === "free_tier_limit") {
    return {
      lastSeenAt: GO_UPSELL_FREE_TIER_LAST_SEEN_AT,
      dontShow: GO_UPSELL_FREE_TIER_DONT_SHOW,
    }
  }
  if (action.reason === "account_rate_limit") {
    return {
      lastSeenAt: GO_UPSELL_ACCOUNT_RATE_LIMIT_LAST_SEEN_AT,
      dontShow: GO_UPSELL_ACCOUNT_RATE_LIMIT_DONT_SHOW,
    }
  }
}

const sessionBindingCommands = [
  "session.share",
  "session.rename",
  "session.delete",
  "session.timeline",
  "session.fork",
  "session.compact",
  "session.unshare",
  "session.undo",
  "session.redo",
  "session.sidebar.toggle",
  "session.toggle.conceal",
  "session.toggle.timestamps",
  "session.toggle.thinking",
  "session.toggle.actions",
  "session.toggle.scrollbar",
  "session.toggle.generic_tool_output",
  "session.page.up",
  "session.page.down",
  "session.line.up",
  "session.line.down",
  "session.half.page.up",
  "session.half.page.down",
  "session.first",
  "session.last",
  "session.messages_last_user",
  "session.message.next",
  "session.message.previous",
  "messages.copy",
  "session.copy",
  "session.export",
  "session.child.first",
  "session.parent",
  "session.child.next",
  "session.child.previous",
] as const

const context = createContext<{
  width: number
  sessionID: string
  conceal: () => boolean
  thinkingMode: () => ThinkingMode
  showThinking: () => boolean
  showTimestamps: () => boolean
  showDetails: () => boolean
  showGenericToolOutput: () => boolean
  diffWrapMode: () => "word" | "none"
  providers: () => ReadonlyMap<string, Provider>
  sync: ReturnType<typeof useSync>
  tui: ReturnType<typeof useTuiConfig>
}>()

function use() {
  const ctx = useContext(context)
  if (!ctx) throw new Error("useContext must be used within a Session component")
  return ctx
}

const GOAL_CONTINUATION_TOKENS = new Set([
  "ok",
  "okay",
  "continue",
  "continuer",
  "commence",
  "commencer",
  "reprends",
  "reprendre",
  "poursuis",
  "poursuivre",
  "resume",
  "reprend",
  "go",
  "suite",
  "next",
  "vas",
  "y",
])

const GOAL_CONTINUATION_FILLER_TOKENS = new Set(["please", "pls", "stp", "svp", "now", "maintenant", "alors"])

function isGoalContinuationPrompt(text: string): boolean {
  const normalized = text
    .toLowerCase()
    .trim()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
  if (!normalized) return false
  const tokens = normalized.split(/\s+/).filter(Boolean)
  if (tokens.length === 0 || tokens.length > 4) return false

  let hasContinuation = false
  for (const token of tokens) {
    if (GOAL_CONTINUATION_FILLER_TOKENS.has(token)) continue
    if (GOAL_CONTINUATION_TOKENS.has(token)) {
      hasContinuation = true
      continue
    }
    return false
  }
  return hasContinuation
}

function generateGoalDraftFromText(userText: string): { goal: string; dod: string[]; outOfScope: string[] } | undefined {
  const text = userText.trim()
  if (!text) return undefined
  const lines = text.split("\n").map((line) => line.trim()).filter(Boolean)
  let goal = ""
  const dod: string[] = []
  const oos: string[] = []

  for (const line of lines) {
    const clean = line.replace(/^[#>\s]*/, "")
    if (!goal && clean.length > 10 && !clean.startsWith("-") && !clean.startsWith("*")) {
      goal = (clean.split(/[.!?]\s/)[0] ?? clean).slice(0, 200)
      break
    }
  }

  for (const line of lines) {
    if (!line.startsWith("-") && !line.startsWith("*")) continue
    const item = line.replace(/^[-*\s]+/, "").trim()
    if (!item || item.length < 3) continue
    const lower = item.toLowerCase()
    if (lower.includes("hors scope") || lower.includes("out of scope") || lower.includes("ne pas ") || lower.includes("exclu")) {
      oos.push(item)
    } else if (!lower.startsWith("goal") && !lower.startsWith("objectif")) {
      dod.push(item)
    }
  }

  if (!goal) return undefined
  if (dod.length === 0) {
    dod.push("Produire une réponse utile et actionnable alignée avec la demande en cours.")
  }
  return { goal, dod, outOfScope: oos }
}

export function Session() {
  const route = useRouteData("session")
  const { navigate } = useRoute()
  const sync = useSync()
  const event = useEvent()
  const project = useProject()
  const tuiConfig = useTuiConfig()
  const kv = useKV()
  const { theme } = useTheme()
  const promptRef = usePromptRef()
  const session = createMemo(() => sync.session.get(route.sessionID))
  const children = createMemo(() => {
    const parentID = session()?.parentID ?? session()?.id
    return sync.data.session
      .filter((x) => x.parentID === parentID || x.id === parentID)
      .toSorted((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  })
  const messages = createMemo(() => sync.data.message[route.sessionID] ?? [])
  const dimensions = useTerminalDimensions()
  // Fenêtrage du fil : monter les ~2 400 parts d'une longue session coûtait plus d'un cœur de TUI
  // pendant un stream (mesure du 2026-11-18 : 134 % CPU avant fenêtrage, 36 % avec un budget fixe
  // de 600 parts). Le budget est désormais **proportionnel à la hauteur visible** (6 parts par
  // ligne de terminal, plancher 240) : monter des composants que l'écran ne peut pas afficher ne
  // sert à rien. Un clic sur l'en-tête élargit la fenêtre pour remonter l'historique.
  const [extraWindow, setExtraWindow] = createSignal(0)
  const windowBudget = createMemo(() => Math.max(240, dimensions().height * 6) + extraWindow())
  const renderedMessages = createMemo(() => {
    const all = messages()
    let total = 0
    let start = all.length
    while (start > 0 && total < windowBudget()) {
      start -= 1
      total += (sync.data.part[all[start]!.id] ?? []).length
    }
    return all.slice(start)
  })
  const hiddenMessages = createMemo(() => messages().length - renderedMessages().length)
  const permissions = createMemo(() => {
    if (session()?.parentID) return []
    return children().flatMap((x) => sync.data.permission[x.id] ?? [])
  })
  const questions = createMemo(() => {
    if (session()?.parentID) return []
    return children().flatMap((x) => sync.data.question[x.id] ?? [])
  })
  const visible = createMemo(() => !session()?.parentID && permissions().length === 0 && questions().length === 0)
  const disabled = createMemo(() => permissions().length > 0 || questions().length > 0)

  // Whether the running run is active. A queued/steer badge is only meaningful
  // while the session is busy; an idle session never shows one.
  const busy = createMemo(() => sync.data.session_status?.[route.sessionID]?.type === "busy")
  // Oldest message the run can still see, so a turn left open before the latest
  // compaction cannot be mistaken for the one being served.
  const visibleFrom = createMemo(() => visibleFromID(messages(), (id) => sync.data.part[id] ?? []))

  const lastAssistant = createMemo(() => {
    return messages().findLast((x) => x.role === "assistant")
  })

  const [sidebar, setSidebar] = kv.signal<"auto" | "hide">("sidebar", "auto")
  const [sidebarOpen, setSidebarOpen] = createSignal(false)
  const [conceal, setConceal] = createSignal(true)
  const thinking = useThinkingMode()
  const thinkingMode = thinking.mode
  const showThinking = createMemo(() => true)
  const [timestamps, setTimestamps] = kv.signal<"hide" | "show">("timestamps", "hide")
  const [showDetails, setShowDetails] = kv.signal("tool_details_visibility", true)
  const [showAssistantMetadata, _setShowAssistantMetadata] = kv.signal("assistant_metadata_visibility", true)
  const [showScrollbar, setShowScrollbar] = kv.signal("scrollbar_visible", true)
  const [diffWrapMode] = kv.signal<"word" | "none">("diff_wrap_mode", "word")
  const [_animationsEnabled, _setAnimationsEnabled] = kv.signal("animations_enabled", true)
  const [showGenericToolOutput, setShowGenericToolOutput] = kv.signal("generic_tool_output_visibility", false)

  const wide = createMemo(() => dimensions().width > 120)
  const sidebarVisible = createMemo(() => {
    if (session()?.parentID) return false
    if (sidebarOpen()) return true
    if (sidebar() === "auto" && wide()) return true
    return false
  })
  const showTimestamps = createMemo(() => timestamps() === "show")
  const [nav, setNav] = kv.signal<NavVisibility>("session_nav", "auto")
  const [navOpen, setNavOpen] = createSignal(false)
  const [navFocused, setNavFocused] = createSignal(false)
  const [navSelected, setNavSelected] = createSignal(0)
  const [navPendingDelete, setNavPendingDelete] = createSignal<string>()

  const [navOverrides, setNavOverrides] = createSignal<Record<string, boolean>>({})
  const [navQuery, setNavQuery] = createSignal("")
  const [navRevealed, setNavRevealed] = createSignal<Record<string, number>>({})
  const [navSearching, setNavSearching] = createSignal(false)
  const navNewShortcut = useCommandShortcut("session.new")
  const navDeleteShortcut = useCommandShortcut("session.delete")
  const navRenameShortcut = useCommandShortcut("session.rename")
  const navSessions = createMemo<NavSession[]>(() =>
    sync.data.session
      .filter((item) => item.parentID === undefined)
      .map((item) => ({
        id: item.id,
        title: item.title,
        activity: navActivity(sync.data.session_status?.[item.id]),
        updated: item.time.updated,
        directory: item.directory,
      })),
  )
  // The added folders, minus the launch folder. Computed once and handed to both the bar and the row
  // model below: the bar lists an added folder even when it holds no session, and the cursor is an
  // index into those rows, so the two must see the exact same list or a click acts on another row.
  const navAdded = createMemo(() => removableDirectories(sync.session.extraDirectories(), sync.path.directory))
  const navList = createMemo(() =>
    navRows(filterNavSessions(navSessions(), navQuery()), route.sessionID, {
      overrides: navOverrides(),
      revealed: navRevealed(),
      reveal: navQuery().length > 0,
      added: navAdded(),
    }),
  )
  const navSel = createMemo(() => navSelection(navList(), route.sessionID, navSelected()))
  // Open on the session being worked on, and follow it when the route changes.
  createEffect(() => {
    const total = navList().length
    setNavSelected(total === 0 ? 0 : navSelection(navList(), route.sessionID, untrack(navSelected)))
  })
  const navShown = createMemo(() => !session()?.parentID && navVisible(nav(), dimensions().width, navOpen()))
  const navWorking = createMemo(() => navSessions().some((item) => item.activity === "busy"))
  // Glyphe de navigation piloté par l'horloge d'animation commune (8 frames ≈ 128 ms) : un seul
  // timer 16 ms pour toute la TUI, et il ne tourne que si la barre est visible et travaille.
  const navTick = useAnimationFrame(() => navShown() && navWorking())
  const navFrame = () => Math.floor(navTick() / 8)
  const contentWidth = createMemo(
    () => dimensions().width - (sidebarVisible() ? 42 : 0) - (navShown() ? NAV_WIDTH : 0) - 4,
  )
  const providers = createMemo(() => Model.index(sync.data.provider))

  const scrollAcceleration = createMemo(() => getScrollAcceleration(tuiConfig))
  const toast = useToast()
  const sdk = useSDK()
  const editor = useEditorContext()

  createEffect(() => {
    const sessionID = route.sessionID
    void (async () => {
      const previousWorkspace = untrack(() => project.workspace.current())
      const result = await sdk.client.session.get({ sessionID }, { throwOnError: true })
      if (!result.data) {
        toast.show({
          message: `Session not found: ${sessionID}`,
          variant: "error",
          duration: 5000,
        })
        navigate({ type: "home" })
        return
      }

      if (result.data.workspaceID !== previousWorkspace) {
        project.workspace.set(result.data.workspaceID)

        // Sync all the data for this workspace. Note that this
        // workspace may not exist anymore which is why this is not
        // fatal. If it doesn't we still want to show the session
        // (which will be non-interactive)
        try {
          await sync.bootstrap({ fatal: false })
        } catch {}
      }
      editor.reconnect(result.data.directory)
      await sync.session.sync(sessionID)
      if (route.sessionID === sessionID && scroll) scroll.scrollBy(100_000)
    })().catch((error) => {
      if (route.sessionID !== sessionID) return
      toast.show({
        message: errorMessage(error),
        variant: "error",
        duration: 5000,
      })
      navigate({ type: "home" })
    })
  })

  let lastSwitch: string | undefined = undefined
  event.on("message.part.updated", (evt) => {
    const part = evt.properties.part
    if (part.type !== "tool") return
    if (part.sessionID !== route.sessionID) return
    if (part.state.status !== "completed") return
    if (part.id === lastSwitch) return

    if (part.tool === "plan_exit") {
      local.agent.set("build")
      lastSwitch = part.id
    } else if (part.tool === "plan_enter") {
      local.agent.set("plan")
      lastSwitch = part.id
    }
  })

  let seeded = false
  let scroll: ScrollBoxRenderable
  let prompt: PromptRef | undefined
  const bind = (r: PromptRef | undefined) => {
    prompt = r
    promptRef.set(r)
    if (seeded || !route.prompt || !r) return
    seeded = true
    r.set(route.prompt)
  }
  const keymap = useOpencodeKeymap()
  const dialog = useDialog()
  const renderer = useRenderer()

  event.on("session.status", (evt) => {
    if (evt.properties.sessionID !== route.sessionID) return
    if (evt.properties.status.type !== "retry") return
    if (!evt.properties.status.action) return
    if (dialog.stack.length > 0) return

    const keys = goUpsellKeys(evt.properties.status.action)
    if (!keys) return

    const seen = kv.get(keys.lastSeenAt)
    if (typeof seen === "number" && Date.now() - seen < GO_UPSELL_WINDOW) return

    if (kv.get(keys.dontShow)) return

    void DialogRetryAction.show(dialog, evt.properties.status.action).then((dontShowAgain) => {
      if (dontShowAgain) kv.set(keys.dontShow, true)
      kv.set(keys.lastSeenAt, Date.now())
    })
  })

  const exit = useExit()

  createEffect(() => {
    const title = Locale.truncate(session()?.title ?? "", 50)
    const pad = (text: string) => text.padEnd(10, " ")
    const weak = (text: string) => UI.Style.TEXT_DIM + pad(text) + UI.Style.TEXT_NORMAL
    const logo = UI.logo("  ").split(/\r?\n/)
    return exit.message.set(
      [
        `${logo[0] ?? ""}`,
        `${logo[1] ?? ""}`,
        `${logo[2] ?? ""}`,
        `${logo[3] ?? ""}`,
        ``,
        `  ${weak("Session")}${UI.Style.TEXT_NORMAL_BOLD}${title}${UI.Style.TEXT_NORMAL}`,
        `  ${weak("Continue")}${UI.Style.TEXT_NORMAL_BOLD}opencodev2 -s ${session()?.id}${UI.Style.TEXT_NORMAL}`,
        ``,
      ].join("\n"),
    )
  })

  // Helper: Find next visible message boundary in direction
  const findNextVisibleMessage = (direction: "next" | "prev"): string | null => {
    const children = scroll.getChildren()
    const messagesList = messages()
    const scrollTop = scroll.y

    // Get visible messages sorted by position, filtering for valid non-synthetic, non-ignored content
    const visibleMessages = children
      .filter((c) => {
        if (!c.id) return false
        const message = messagesList.find((m) => m.id === c.id)
        if (!message) return false

        // Check if message has valid non-synthetic, non-ignored text parts
        const parts = sync.data.part[message.id]
        if (!parts || !Array.isArray(parts)) return false

        return parts.some((part) => part && part.type === "text" && !part.synthetic && !part.ignored)
      })
      .sort((a, b) => a.y - b.y)

    if (visibleMessages.length === 0) return null

    if (direction === "next") {
      // Find first message below current position
      return visibleMessages.find((c) => c.y > scrollTop + 10)?.id ?? null
    }
    // Find last message above current position
    return [...visibleMessages].reverse().find((c) => c.y < scrollTop - 10)?.id ?? null
  }

  // Helper: Scroll to message in direction or fallback to page scroll
  const scrollToMessage = (direction: "next" | "prev", dialog: ReturnType<typeof useDialog>) => {
    const targetID = findNextVisibleMessage(direction)

    if (!targetID) {
      scroll.scrollBy(direction === "next" ? scroll.height : -scroll.height)
      dialog.clear()
      return
    }

    const child = scroll.getChildren().find((c) => c.id === targetID)
    if (child) scroll.scrollBy(child.y - scroll.y - 1)
    dialog.clear()
  }

  function toBottom() {
    setTimeout(() => {
      if (!scroll || scroll.isDestroyed) return
      scroll.scrollTo(scroll.scrollHeight)
    }, 50)
  }

  const local = useLocal()

  function moveFirstChild() {
    if (children().length === 1) return
    const next = children().find((x) => !!x.parentID)
    if (next) {
      navigate({
        type: "session",
        sessionID: next.id,
      })
    }
  }

  function moveChild(direction: number) {
    if (children().length === 1) return

    const sessions = children().filter((x) => !!x.parentID)
    let next = sessions.findIndex((x) => x.id === session()?.id) - direction

    if (next >= sessions.length) next = 0
    if (next < 0) next = sessions.length - 1
    if (sessions[next]) {
      navigate({
        type: "session",
        sessionID: sessions[next].id,
      })
    }
  }

  function childSessionHandler(func: () => void) {
    return () => {
      if (!session()?.parentID || dialog.stack.length > 0) return
      func()
    }
  }

  const isGoalStateValid = (gs: any) => {
    if (!gs || gs.status === "skipped") return false
    if (typeof gs.goal !== "string" || gs.goal.trim().length === 0) return false
    if (!Array.isArray(gs.dod)) return false
    return gs.dod.some((item: unknown) => typeof item === "string" && item.trim().length > 0)
  }

  const buildGoalSourceFromSession = () => {
    const msgs = sync.data.message[route.sessionID] ?? []
    const userTexts = msgs
      .filter((m) => m.role === "user")
      .map((m) => {
        const parts = sync.data.part[m.id] ?? []
        return parts
          .filter((p): p is TextPart => p.type === "text" && !p.synthetic && !p.ignored)
          .map((p) => p.text)
          .join("\n")
          .trim()
      })
      .filter(Boolean)

    const last = userTexts.at(-1) ?? ""
    const shouldFallback = !last || last.length < 40 || isGoalContinuationPrompt(last)
    if (!shouldFallback) return last

    return userTexts.filter((text) => !isGoalContinuationPrompt(text) || text.length > 40).slice(-3).join("\n") || last
  }

  const buildGoalStatePayload = (forceRegenerate: boolean) => {
    const now = Date.now()
    const currentGoalState = (session() as any)?.goalState
    const sourceText = buildGoalSourceFromSession()
    const draft = generateGoalDraftFromText(sourceText)
    const goal =
      draft?.goal?.trim() ||
      sourceText
        .split(/\r?\n/)
        .map((line) => line.trim())
        .find(Boolean) ||
      "Continuer la tâche demandée par l'utilisateur"

    const next = {
      status: "draft",
      source: "auto",
      goal,
      dod: draft?.dod?.length
        ? [...draft.dod]
        : ["Produire une réponse utile et actionnable alignée avec la demande en cours."],
      outOfScope: [...(draft?.outOfScope ?? [])],
      compressed: "",
      version: forceRegenerate ? ((currentGoalState?.version ?? 0) + 1) : (currentGoalState?.version ?? 1),
      updatedAt: now,
    }

    next.compressed = serializeGoalStateCompressed(next.goal, next.dod, next.outOfScope)

    return next
  }

  const sessionCommandList = createMemo(() => [
    {
      title: session()?.share?.url ? "Copy share link" : "Share session",
      value: "session.share",
      suggested: route.type === "session",
      category: "Session",
      enabled: sync.data.config.share !== "disabled",
      slash: {
        name: "share",
      },
      run: async () => {
        const copy = (url: string) =>
          Clipboard.copy(url)
            .then(() => toast.show({ message: "Share URL copied to clipboard!", variant: "success" }))
            .catch(() => toast.show({ message: "Failed to copy URL to clipboard", variant: "error" }))
        const url = session()?.share?.url
        if (url) {
          await copy(url)
          dialog.clear()
          return
        }
        if (!kv.get("share_consent", false)) {
          const ok = await DialogConfirm.show(dialog, "Share Session", "Are you sure you want to share it?")
          if (ok !== true) return
          kv.set("share_consent", true)
        }
        await sdk.client.session
          .share({
            sessionID: route.sessionID,
          })
          .then((res) => copy(res.data!.share!.url))
          .catch((error) => {
            toast.show({
              message: error instanceof Error ? error.message : "Failed to share session",
              variant: "error",
            })
          })
        dialog.clear()
      },
    },
    {
      title: "Rename session",
      value: "session.rename",
      category: "Session",
      slash: {
        name: "rename",
      },
      run: () => {
        dialog.replace(() => <DialogSessionRename session={route.sessionID} />)
      },
    },
    {
      title: "Delete session",
      value: "session.delete",
      category: "Session",
      run: () => {
        const folder = removableDirKey(navList(), navSel()); if (folder) return void sync.session.removeDirectory(folder); const target = selectionSessionID(navList(), navSel()) ?? route.sessionID
        if (target) void navDelete(target)
      },
    },
    {
      title: "Remove added folder from session list",
      value: "session.directory.remove",
      category: "Session",
      run: () => {
        const folder = removableDirKey(navList(), navSel())
        if (folder) void sync.session.removeDirectory(folder)
      },
    },
    {
      title: "Jump to message",
      value: "session.timeline",
      category: "Session",
      slash: {
        name: "timeline",
      },
      run: () => {
        dialog.replace(() => (
          <DialogTimeline
            onMove={(messageID) => {
              const child = scroll.getChildren().find((child) => {
                return child.id === messageID
              })
              if (child) scroll.scrollBy(child.y - scroll.y - 1)
            }}
            sessionID={route.sessionID}
            setPrompt={(promptInfo) => prompt?.set(promptInfo)}
          />
        ))
      },
    },
    {
      title: "Fork session",
      value: "session.fork",
      category: "Session",
      slash: {
        name: "fork",
      },
      run: () => {
        dialog.replace(() => (
          <DialogForkFromTimeline
            onMove={(messageID) => {
              if (!messageID) return
              const child = scroll.getChildren().find((child) => {
                return child.id === messageID
              })
              if (child) scroll.scrollBy(child.y - scroll.y - 1)
            }}
            sessionID={route.sessionID}
          />
        ))
      },
    },
    {
      title: "Compact session",
      value: "session.compact",
      category: "Session",
      slash: {
        name: "compact",
        aliases: ["summarize"],
      },
      run: () => {
        const selectedModel = local.model.current()
        if (!selectedModel) {
          toast.show({
            variant: "warning",
            message: "Connect a provider to summarize this session",
            duration: 3000,
          })
          return
        }
        void sdk.client.session.summarize({
          sessionID: route.sessionID,
          modelID: selectedModel.modelID,
          providerID: selectedModel.providerID,
        })
        dialog.clear()
      },
    },
    {
      title: "Goal: Approve",
      value: "session.goal.approve",
      category: "Session",
      slash: {
        name: "goal-approve",
        aliases: ["approve-goal"],
      },
      enabled: (() => {
        const s = session()
        if (!s) return false
        const gs = (s as any).goalState
        return gs && gs.status !== "approved" && gs.status !== "skipped"
      })(),
      run: async () => {
        const s = session()
        if (!s) return
        const gs = (s as any).goalState
        if (!gs) return
        const confirmed = await DialogConfirm.show(
          dialog,
          "Approve Goal",
          `Approve the current goal to guide this task?\n\n"${gs.goal}"`,
        )
        if (confirmed !== true) return
        const updated = { ...gs, status: "approved", source: "user", updatedAt: Date.now() }
        await sdk.client.session.update({
          sessionID: route.sessionID,
          goalState: updated,
        } as any)
        dialog.clear()
        toast.show({ message: "Goal approved ✅", variant: "success", duration: 3000 })
      },
    },
    {
      title: "Goal: Generate",
      value: "session.goal.generate",
      category: "Session",
      slash: {
        name: "goal-generate",
        aliases: ["generate-goal"],
      },
      run: async () => {
        const s = session()
        if (!s) return
        const gs = (s as any).goalState
        if (isGoalStateValid(gs)) {
          toast.show({ message: "Goal already available ✅", variant: "info", duration: 2500 })
          dialog.clear()
          return
        }

        const next = buildGoalStatePayload(false)
        await sdk.client.session.update({
          sessionID: route.sessionID,
          goalState: next,
        } as any)
        dialog.clear()
        toast.show({ message: "Goal generated ✨", variant: "success", duration: 3000 })
      },
    },
    {
      title: "Goal: Regenerate",
      value: "session.goal.regenerate",
      category: "Session",
      slash: {
        name: "goal-regenerate",
        aliases: ["regen-goal"],
      },
      run: async () => {
        const next = buildGoalStatePayload(true)
        await sdk.client.session.update({
          sessionID: route.sessionID,
          goalState: next,
        } as any)
        dialog.clear()
        toast.show({ message: "Goal regenerated 🔄", variant: "success", duration: 3000 })
      },
    },
    {
      title: "Goal: Edit",
      value: "session.goal.edit",
      category: "Session",
      slash: {
        name: "goal-edit",
        aliases: ["edit-goal"],
      },
      run: async () => {
        const s = session()
        if (!s) return
        // Sans contrat existant, le bouton de la barre latérale sert à en **créer** un : un
        // état vide passe par le même gabarit et la même garde (« Goal cannot be empty »),
        // donc un clic ne peut pas écrire un contrat vide.
        const gs = (s as any).goalState ?? {
          goal: "",
          dod: [],
          outOfScope: [],
          status: "edited",
          source: "user",
          version: 1,
          updatedAt: Date.now(),
        }
        const result = await DialogGoalEdit.show(dialog, {
          value: buildGoalEditTemplate(gs),
        })
        if (result === undefined || result === null) return
        const parsed = parseGoalEditInput(result)
        if (!parsed.goal) {
          toast.show({
            message: "Goal cannot be empty",
            variant: "error",
            duration: 3000,
          })
          return
        }

        const previousDod = normalizeGoalList(gs.dod)
        const dod = parsed.dod.length > 0 ? parsed.dod : previousDod.length > 0 ? previousDod : [MINIMAL_DOD_ITEM]
        const outOfScope = parsed.outOfScope
        const updated = {
          ...gs,
          status: "edited",
          source: "user",
          goal: parsed.goal,
          dod,
          outOfScope,
          compressed: serializeGoalStateCompressed(parsed.goal, dod, outOfScope),
          version: (gs.version || 1) + 1,
          updatedAt: Date.now(),
        }
        await sdk.client.session.update({
          sessionID: route.sessionID,
          goalState: updated,
        } as any)
        dialog.clear()
        toast.show({ message: "Goal updated ✏️", variant: "success", duration: 3000 })
      },
    },
    {
      title: "Goal: Skip",
      value: "session.goal.skip",
      category: "Session",
      slash: {
        name: "goal-skip",
        aliases: ["skip-goal"],
      },
      enabled: (() => {
        const s = session()
        if (!s) return false
        const gs = (s as any).goalState
        return gs && gs.status !== "skipped"
      })(),
      run: async () => {
        const s = session()
        if (!s) return
        const gs = (s as any).goalState
        if (!gs) return
        const confirmed = await DialogConfirm.show(
          dialog,
          "Skip Goal",
          "Skip the current goal? The task contract will no longer be injected into the system prompt.",
        )
        if (confirmed !== true) return
        const updated = { ...gs, status: "skipped", source: "user", updatedAt: Date.now() }
        await sdk.client.session.update({
          sessionID: route.sessionID,
          goalState: updated,
        } as any)
        dialog.clear()
        toast.show({ message: "Goal skipped ⏭️", variant: "info", duration: 3000 })
      },
    },
    {
      title: "Unshare session",
      value: "session.unshare",
      category: "Session",
      enabled: !!session()?.share?.url,
      slash: {
        name: "unshare",
      },
      run: async () => {
        await sdk.client.session
          .unshare({
            sessionID: route.sessionID,
          })
          .then(() => toast.show({ message: "Session unshared successfully", variant: "success" }))
          .catch((error) => {
            toast.show({
              message: error instanceof Error ? error.message : "Failed to unshare session",
              variant: "error",
            })
          })
        dialog.clear()
      },
    },
    {
      title: "Undo previous message",
      value: "session.undo",
      category: "Session",
      slash: {
        name: "undo",
      },
      run: async () => {
        const status = sync.data.session_status?.[route.sessionID]
        if (status?.type !== "idle") await sdk.client.session.abort({ sessionID: route.sessionID }).catch(() => {})
        const revert = session()?.revert?.messageID
        const message = messages().findLast((x) => (!revert || x.id < revert) && x.role === "user")
        if (!message) return
        void sdk.client.session
          .revert({
            sessionID: route.sessionID,
            messageID: message.id,
          })
          .then(() => {
            toBottom()
          })
        const parts = sync.data.part[message.id]
        prompt?.set(
          parts.reduce(
            (agg, part) => {
              if (part.type === "text") {
                if (!part.synthetic) agg.input += part.text
              }
              if (part.type === "file") agg.parts.push(part)
              return agg
            },
            { input: "", parts: [] as PromptInfo["parts"] },
          ),
        )
        dialog.clear()
      },
    },
    {
      title: "Redo",
      value: "session.redo",
      category: "Session",
      enabled: !!session()?.revert?.messageID,
      slash: {
        name: "redo",
      },
      run: () => {
        dialog.clear()
        const messageID = session()?.revert?.messageID
        if (!messageID) return
        const message = messages().find((x) => x.role === "user" && x.id > messageID)
        if (!message) {
          void sdk.client.session.unrevert({
            sessionID: route.sessionID,
          })
          prompt?.set({ input: "", parts: [] })
          return
        }
        void sdk.client.session.revert({
          sessionID: route.sessionID,
          messageID: message.id,
        })
      },
    },
    {
      title: navShown() ? "Hide session navbar" : "Show session navbar",
      value: "session.nav.toggle",
      category: "Session",
      run: () => {
        batch(() => {
          if (navFocused()) {
            setNav(() => "hide")
            setNavOpen(false)
            setNavFocused(false)
            return
          }
          if (navShown()) {
            setNavFocused(true)
            return
          }
          setNav(() => "auto")
          setNavOpen(true)
          setNavFocused(true)
        })
        dialog.clear()
      },
    },
    {
      title: sidebarVisible() ? "Hide sidebar" : "Show sidebar",
      value: "session.sidebar.toggle",
      category: "Session",
      run: () => {
        batch(() => {
          const isVisible = sidebarVisible()
          setSidebar(() => (isVisible ? "hide" : "auto"))
          setSidebarOpen(!isVisible)
        })
        dialog.clear()
      },
    },
    {
      title: conceal() ? "Disable code concealment" : "Enable code concealment",
      value: "session.toggle.conceal",
      category: "Session",
      run: () => {
        setConceal((prev) => !prev)
        dialog.clear()
      },
    },
    {
      title: showTimestamps() ? "Hide timestamps" : "Show timestamps",
      value: "session.toggle.timestamps",
      category: "Session",
      slash: {
        name: "timestamps",
        aliases: ["toggle-timestamps"],
      },
      run: () => {
        setTimestamps((prev) => (prev === "show" ? "hide" : "show"))
        dialog.clear()
      },
    },
    {
      title: (() => {
        const next = nextThinkingMode(thinkingMode())
        if (next === "hide") return "Collapse thinking"
        return "Expand thinking"
      })(),
      value: "session.toggle.thinking",
      category: "Session",
      slash: {
        name: "thinking",
        aliases: ["toggle-thinking"],
      },
      run: () => {
        thinking.set(nextThinkingMode(thinkingMode()))
        dialog.clear()
      },
    },
    {
      title: showDetails() ? "Hide tool details" : "Show tool details",
      value: "session.toggle.actions",
      category: "Session",
      run: () => {
        setShowDetails((prev) => !prev)
        dialog.clear()
      },
    },
    {
      title: "Toggle session scrollbar",
      value: "session.toggle.scrollbar",
      category: "Session",
      run: () => {
        setShowScrollbar((prev) => !prev)
        dialog.clear()
      },
    },
    {
      title: showGenericToolOutput() ? "Hide generic tool output" : "Show generic tool output",
      value: "session.toggle.generic_tool_output",
      category: "Session",
      run: () => {
        setShowGenericToolOutput((prev) => !prev)
        dialog.clear()
      },
    },
    {
      title: "Page up",
      value: "session.page.up",
      category: "Session",
      hidden: true,
      run: () => {
        scroll.scrollBy(-scroll.height / 2)
        dialog.clear()
      },
    },
    {
      title: "Page down",
      value: "session.page.down",
      category: "Session",
      hidden: true,
      run: () => {
        scroll.scrollBy(scroll.height / 2)
        dialog.clear()
      },
    },
    {
      title: "Line up",
      value: "session.line.up",
      category: "Session",
      hidden: true,
      run: () => {
        scroll.scrollBy(-1)
        dialog.clear()
      },
    },
    {
      title: "Line down",
      value: "session.line.down",
      category: "Session",
      hidden: true,
      run: () => {
        scroll.scrollBy(1)
        dialog.clear()
      },
    },
    {
      title: "Half page up",
      value: "session.half.page.up",
      category: "Session",
      hidden: true,
      run: () => {
        scroll.scrollBy(-scroll.height / 4)
        dialog.clear()
      },
    },
    {
      title: "Half page down",
      value: "session.half.page.down",
      category: "Session",
      hidden: true,
      run: () => {
        scroll.scrollBy(scroll.height / 4)
        dialog.clear()
      },
    },
    {
      title: "First message",
      value: "session.first",
      category: "Session",
      hidden: true,
      run: () => {
        scroll.scrollTo(0)
        dialog.clear()
      },
    },
    {
      title: "Last message",
      value: "session.last",
      category: "Session",
      hidden: true,
      run: () => {
        scroll.scrollTo(scroll.scrollHeight)
        dialog.clear()
      },
    },
    {
      title: "Jump to last user message",
      value: "session.messages_last_user",
      category: "Session",
      hidden: true,
      run: () => {
        const messages = sync.data.message[route.sessionID]
        if (!messages || !messages.length) return

        // Find the most recent user message with non-ignored, non-synthetic text parts
        for (let i = messages.length - 1; i >= 0; i--) {
          const message = messages[i]
          if (!message || message.role !== "user") continue

          const parts = sync.data.part[message.id]
          if (!parts || !Array.isArray(parts)) continue

          const hasValidTextPart = parts.some(
            (part) => part && part.type === "text" && !part.synthetic && !part.ignored,
          )

          if (hasValidTextPart) {
            const child = scroll.getChildren().find((child) => {
              return child.id === message.id
            })
            if (child) scroll.scrollBy(child.y - scroll.y - 1)
            break
          }
        }
      },
    },
    {
      title: "Next message",
      value: "session.message.next",
      category: "Session",
      hidden: true,
      run: () => scrollToMessage("next", dialog),
    },
    {
      title: "Previous message",
      value: "session.message.previous",
      category: "Session",
      hidden: true,
      run: () => scrollToMessage("prev", dialog),
    },
    {
      title: "Copy last assistant message",
      value: "messages.copy",
      category: "Session",
      run: () => {
        const revertID = session()?.revert?.messageID
        const lastAssistantMessage = messages().findLast(
          (msg) => msg.role === "assistant" && (!revertID || msg.id < revertID),
        )
        if (!lastAssistantMessage) {
          toast.show({ message: "No assistant messages found", variant: "error" })
          dialog.clear()
          return
        }

        const parts = sync.data.part[lastAssistantMessage.id] ?? []
        const textParts = parts.filter((part) => part.type === "text")
        if (textParts.length === 0) {
          toast.show({ message: "No text parts found in last assistant message", variant: "error" })
          dialog.clear()
          return
        }

        const text = textParts
          .map((part) => part.text)
          .join("\n")
          .trim()
        if (!text) {
          toast.show({
            message: "No text content found in last assistant message",
            variant: "error",
          })
          dialog.clear()
          return
        }

        Clipboard.copy(text)
          .then(() => toast.show({ message: "Message copied to clipboard!", variant: "success" }))
          .catch(() => toast.show({ message: "Failed to copy to clipboard", variant: "error" }))
        dialog.clear()
      },
    },
    {
      title: "Copy session transcript",
      value: "session.copy",
      category: "Session",
      slash: {
        name: "copy",
      },
      run: async () => {
        try {
          const sessionData = session()
          if (!sessionData) return
          const sessionMessages = messages()
          const transcript = formatTranscript(
            sessionData,
            sessionMessages.map((msg) => ({ info: msg, parts: sync.data.part[msg.id] ?? [] })),
            {
              thinking: showThinking(),
              toolDetails: showDetails(),
              assistantMetadata: showAssistantMetadata(),
              providers: sync.data.provider,
            },
          )
          await Clipboard.copy(transcript)
          toast.show({ message: "Session transcript copied to clipboard!", variant: "success" })
        } catch {
          toast.show({ message: "Failed to copy session transcript", variant: "error" })
        }
        dialog.clear()
      },
    },
    {
      title: "Export session transcript",
      value: "session.export",
      category: "Session",
      slash: {
        name: "export",
      },
      run: async () => {
        try {
          const sessionData = session()
          if (!sessionData) return
          const sessionMessages = messages()

          const defaultFilename = `session-${sessionData.id.slice(0, 8)}.md`

          const options = await DialogExportOptions.show(
            dialog,
            defaultFilename,
            showThinking(),
            showDetails(),
            showAssistantMetadata(),
            false,
          )

          if (options === null) return

          const transcript = formatTranscript(
            sessionData,
            sessionMessages.map((msg) => ({ info: msg, parts: sync.data.part[msg.id] ?? [] })),
            {
              thinking: options.thinking,
              toolDetails: options.toolDetails,
              assistantMetadata: options.assistantMetadata,
              providers: sync.data.provider,
            },
          )

          if (options.openWithoutSaving) {
            // Just open in editor without saving
            await Editor.open({
              value: transcript,
              renderer,
              cwd: project.instance.path().worktree || project.instance.directory() || process.cwd(),
            })
          } else {
            const exportDir = process.cwd()
            const filename = options.filename.trim()
            const filepath = path.join(exportDir, filename)

            await Filesystem.write(filepath, transcript)

            // Open with EDITOR if available
            const result = await Editor.open({
              value: transcript,
              renderer,
              cwd: project.instance.path().worktree || project.instance.directory() || process.cwd(),
            })
            if (result !== undefined) {
              await Filesystem.write(filepath, result)
            }

            toast.show({ message: `Session exported to ${filename}`, variant: "success" })
          }
        } catch {
          toast.show({ message: "Failed to export session", variant: "error" })
        }
        dialog.clear()
      },
    },
    {
      title: "Go to child session",
      value: "session.child.first",
      category: "Session",
      hidden: true,
      run: () => {
        moveFirstChild()
        dialog.clear()
      },
    },
    {
      title: "Go to parent session",
      value: "session.parent",
      category: "Session",
      hidden: true,
      enabled: !!session()?.parentID,
      run: childSessionHandler(() => {
        const parentID = session()?.parentID
        if (parentID) {
          navigate({
            type: "session",
            sessionID: parentID,
          })
        }
        dialog.clear()
      }),
    },
    {
      title: "Next child session",
      value: "session.child.next",
      category: "Session",
      hidden: true,
      enabled: !!session()?.parentID,
      run: childSessionHandler(() => {
        moveChild(1)
        dialog.clear()
      }),
    },
    {
      title: "Previous child session",
      value: "session.child.previous",
      category: "Session",
      hidden: true,
      enabled: !!session()?.parentID,
      run: childSessionHandler(() => {
        moveChild(-1)
        dialog.clear()
      }),
    },
  ])

  const sessionCommands = createMemo(() =>
    sessionCommandList().map((command) => ({
      namespace: "palette",
      name: command.value,
      desc: "description" in command ? command.description : undefined,
      slashName: "slash" in command ? command.slash?.name : undefined,
      slashAliases: "slash" in command ? command.slash?.aliases : undefined,
      ...command,
    })),
  )

  useBindings(() => ({
    commands: sessionCommands(),
  }))

  useBindings(() => ({
    mode: OPENCODE_BASE_MODE,
    bindings: tuiConfig.keybinds.gather("session", sessionBindingCommands),
  }))

  const revertInfo = createMemo(() => session()?.revert)
  const revertMessageID = createMemo(() => revertInfo()?.messageID)

  const revertDiffFiles = createMemo(() => getRevertDiffFiles(revertInfo()?.diff ?? ""))

  const revertRevertedMessages = createMemo(() => {
    const messageID = revertMessageID()
    if (!messageID) return []
    return messages().filter((x) => x.id >= messageID && x.role === "user")
  })

  const revert = createMemo(() => {
    const info = revertInfo()
    if (!info) return
    if (!info.messageID) return
    // Un revert dont la cible n'existe plus est caduc : tout message a un id supérieur ou égal, donc
    // la règle de masquage ci-dessous viderait le transcript entier. Cas mesuré le 2026-10-23 : une
    // demande de revert arrivée pendant la purge d'une demande précédente ré-armait la cible déjà
    // supprimée, et le tour réussi qui suivait (hi → réponse, finish=stop) restait invisible alors
    // que la session avait bien tourné (38 923 tokens facturés). Sans cible, rien n'est masqué.
    if (!messages().some((message) => message.id === info.messageID)) return
    return {
      messageID: info.messageID,
      reverted: revertRevertedMessages(),
      diff: info.diff,
      diffFiles: revertDiffFiles(),
    }
  })

  // snap to bottom when session changes
  createEffect(on(() => route.sessionID, toBottom))

  const navDelete = async (id: string) => {
    if (navPendingDelete() !== id) {
      setNavPendingDelete(id)
      return
    }
    setNavPendingDelete(undefined)
    const result = await sdk.client.session.delete({ sessionID: id })
    if (result.error) {
      toast.show({ message: "Failed to delete session", variant: "error", duration: 5000 })
      return
    }
    if (route.sessionID === id) navigate({ type: "home" })
  }
  const navRename = (id: string) => {
    setNavFocused(false)
    dialog.replace(() => <DialogSessionRename session={id} />)
  }

  const navOpenSession = (id: string) => {
    setNavFocused(false)
    navigate({ type: "session", sessionID: id })
  }
  const navToggleDir = (key: string, collapsed: boolean) => setNavOverrides((current) => toggleCollapsed(current, key.slice("dir:".length), collapsed))
  const navToggleMore = (key: string, hidden: number) =>
    setNavRevealed((current) => (hidden > 0 ? revealMore(current, key) : revealLess(current, key)))

  return (
    <PathFormatterProvider path={session()?.directory}>
      <context.Provider
        value={{
          get width() {
            return contentWidth()
          },
          sessionID: route.sessionID,
          conceal,
          thinkingMode,
          showThinking,
          showTimestamps,
          showDetails,
          showGenericToolOutput,
          diffWrapMode,
          providers,
          sync,
          tui: tuiConfig,
        }}
      >
        <box flexDirection="row" flexGrow={1} minHeight={0} onMouseUp={() => setNavPendingDelete(undefined)}>
          <Show when={navShown()}>
            <SessionNavBar
                            sessions={filterNavSessions(navSessions(), navQuery())}
              activeID={route.sessionID}
              selected={navSel()}
              focused={navFocused()}
              height={navListHeight(dimensions().height)}
              added={navAdded()} origin={sync.path.directory}
              overrides={navOverrides()}
              revealed={navRevealed()}
              frame={navFrame()}
              pendingDelete={navPendingDelete()}
              shortcuts={{ new: navNewShortcut(), delete: navDeleteShortcut(), rename: navRenameShortcut() }}
              onMove={(delta) => setNavSelected(moveSelectionRows(navList(), navSelected(), delta))}
              onOpen={navOpenSession}
              onToggleDir={navToggleDir}
              onToggleMore={navToggleMore}
              onDelete={(id) => void navDelete(id)}
              onRename={(id) => navRename(id)}
              onClearPending={() => setNavPendingDelete(undefined)}
              searchQuery={navQuery()}
              searching={navSearching()}
              onSearch={setNavQuery}
              onSearchFocus={(focused) => {
                setNavSearching(focused)
                // A focused editor owns `input.backspace`, and a handled binding stops the raw
                // keypress this bar listens to, so hand the keyboard over while searching.
                if (focused) promptRef.current?.blur()
                else promptRef.current?.focus()
              }}
              onNew={() => {
                setNavFocused(false)
                openSessionFolder({
                  dialog,
                  sdk,
                  local,
                  directories: usedDirectories(sync.data.session),
                  onDirectoryUsed: (directory) => void sync.session.addDirectory(directory),
                  onCreated: (sessionID) => navigate({ type: "session", sessionID }),
                  onNoModel: () => navigate({ type: "home" }),
                })
              }}
              onClose={() => setNavFocused(false)}
            />
          </Show>
          <box flexGrow={1} minHeight={0} paddingBottom={1} paddingLeft={2} paddingRight={2} gap={1}>
            <TuiPluginRuntime.Slot name="session_top" />
            <Show when={session()}>
              <Show when={sessionPanel() === "session"}>
              <scrollbox
                ref={(r) => (scroll = r)}
                viewportOptions={{
                  paddingRight: showScrollbar() ? 1 : 0,
                }}
                verticalScrollbarOptions={{
                  paddingLeft: 1,
                  visible: showScrollbar(),
                  showArrows: true,
                  arrowOptions: {
                    foregroundColor: theme.textMuted,
                    backgroundColor: theme.backgroundElement,
                  },
                  trackOptions: {
                    backgroundColor: theme.backgroundPanel,
                    foregroundColor: theme.borderActive,
                  },
                }}
                stickyScroll={true}
                stickyStart="bottom"
                flexGrow={1}
                scrollAcceleration={scrollAcceleration()}
              >
                <box height={1} />
                <Show when={hiddenMessages() > 0}>
                  <box paddingLeft={3} flexShrink={0} onMouseUp={() => setExtraWindow((n) => n + 300)}>
                    <text fg={theme.textMuted}>
                      {`… ${hiddenMessages()} message(s) plus anciens masqués — cliquer pour les afficher`}
                    </text>
                  </box>
                </Show>
                <For each={renderedMessages()}>
                  {(message, index) => (
                    <Switch>
                      <Match when={message.id === revert()?.messageID}>
                        {(function () {
                          const redoShortcut = useCommandShortcut("session.redo")
                          const [hover, setHover] = createSignal(false)
                          const dialog = useDialog()

                          const handleUnrevert = async () => {
                            const confirmed = await DialogConfirm.show(
                              dialog,
                              "Confirm Redo",
                              "Are you sure you want to restore the reverted messages?",
                            )
                            if (confirmed) {
                              keymap.dispatchCommand("session.redo")
                            }
                          }

                          return (
                            <box
                              onMouseOver={() => setHover(true)}
                              onMouseOut={() => setHover(false)}
                              onMouseUp={handleUnrevert}
                              marginTop={1}
                              flexShrink={0}
                              border={["left"]}
                              customBorderChars={SplitBorder.customBorderChars}
                              borderColor={theme.backgroundPanel}
                            >
                              <box
                                paddingTop={1}
                                paddingBottom={1}
                                paddingLeft={2}
                                backgroundColor={hover() ? theme.backgroundElement : theme.backgroundPanel}
                              >
                                <text fg={theme.textMuted}>{`${revert()!.reverted.length} message reverted`}</text>
                                <text fg={theme.textMuted}>
                                  <span style={{ fg: theme.text }}>{redoShortcut()}</span> or /redo to restore
                                </text>
                                <Show when={revert()!.diffFiles?.length}>
                                  <box marginTop={1}>
                                    <For each={revert()!.diffFiles}>
                                      {(file) => (
                                        <text fg={theme.text}>
                                          {file.filename}
                                          <Show when={file.additions > 0}>
                                            <span style={{ fg: theme.diffAdded }}> +{file.additions}</span>
                                          </Show>
                                          <Show when={file.deletions > 0}>
                                            <span style={{ fg: theme.diffRemoved }}> -{file.deletions}</span>
                                          </Show>
                                        </text>
                                      )}
                                    </For>
                                  </box>
                                </Show>
                              </box>
                            </box>
                          )
                        })()}
                      </Match>
                      <Match when={revert()?.messageID && message.id >= revert()!.messageID}>
                        <></>
                      </Match>
                      <Match when={isDeliveredSteer(messages(), message, (id) => sync.data.part[id] ?? [])}>
                        {/*
                          Un steer déjà pris par le run ne s'affiche nulle part : le modèle l'a
                          consommé à l'intérieur d'un tour qui existait déjà, donc le montrer —
                          ici comme dans le flux de l'assistant — duplique un prompt déjà lu, à
                          une position qui dépend de frontières de steps invisibles côté client.
                          Tant qu'il est en attente, le badge STEER fait le retour ; une fois
                          livré, il n'y a plus rien à en dire.
                        */}
                        <></>
                      </Match>
                      <Match when={message.role === "user"}>
                        {(function () {
                          const status = queuedUserStatus({
                            message,
                            parts: sync.data.part[message.id] ?? [],
                            messages: messages(),
                            busy: busy(),
                            visibleFrom: visibleFrom(),
                            partsOf: (id) => sync.data.part[id] ?? [],
                          })
                          return (
                            <UserMessage
                              index={index()}
                              onMouseUp={() => {
                                if (renderer.getSelection()?.getSelectedText()) return
                                dialog.replace(() => (
                                  <DialogMessage
                                    messageID={message.id}
                                    sessionID={route.sessionID}
                                    setPrompt={(promptInfo) => prompt?.set(promptInfo)}
                                  />
                                ))
                              }}
                              message={message as UserMessage}
                              parts={sync.data.part[message.id] ?? []}
                              status={status}
                              answered={turnAnswered(messages(), message.id)}
                            />
                          )
                        })()}
                      </Match>
                      <Match when={message.role === "assistant"}>
                        <AssistantMessage
                          last={lastAssistant()?.id === message.id}
                          message={message as AssistantMessage}
                          parts={sync.data.part[message.id] ?? []}
                        />
                      </Match>
                    </Switch>
                  )}
                </For>
              </scrollbox>
              </Show>
              <Show when={sessionPanel() === "config"}>
                <TuiPluginRuntime.Slot name="session_config" />
              </Show>
              <Show when={sessionPanel() === "logs"}>
                <TuiPluginRuntime.Slot name="session_logs" />
              </Show>
              <box flexShrink={0} zIndex={1000}>
                <Show when={permissions().length > 0}>
                  <PermissionPrompt request={permissions()[0]} />
                </Show>
                <Show when={permissions().length === 0 && questions().length > 0}>
                  <QuestionPrompt
                    request={questions()[0]}
                    directory={sessionDirectory(sync.data.session, questions()[0]?.sessionID)}
                  />
                </Show>
                <Show when={session()?.parentID} fallback={<SubagentBar />}>
                  <SubagentFooter />
                </Show>
                <Show when={visible()}>
                  <TuiPluginRuntime.Slot
                    name="session_prompt"
                    mode="replace"
                    session_id={route.sessionID}
                    visible={visible()}
                    disabled={disabled()}
                    on_submit={toBottom}
                    ref={bind}
                  >
                    <Prompt
                      visible={visible()}
                      ref={bind}
                      disabled={disabled()}
                      onSubmit={() => {
                        toBottom()
                      }}
                      sessionID={route.sessionID}
                      right={<TuiPluginRuntime.Slot name="session_prompt_right" session_id={route.sessionID} />}
                    />
                  </TuiPluginRuntime.Slot>
                </Show>
              </box>
            </Show>
            <Toast />
          </box>
          <Show when={sidebarVisible()}>
            <Switch>
              <Match when={wide()}>
                <Sidebar sessionID={route.sessionID} />
              </Match>
              <Match when={!wide()}>
                <box
                  position="absolute"
                  top={0}
                  left={0}
                  right={0}
                  bottom={0}
                  alignItems="flex-end"
                  backgroundColor={RGBA.fromInts(0, 0, 0, 70)}
                >
                  <Sidebar sessionID={route.sessionID} />
                </box>
              </Match>
            </Switch>
          </Show>
        </box>
      </context.Provider>
    </PathFormatterProvider>
  )
}

const MIME_BADGE: Record<string, string> = {
  "text/plain": "txt",
  "image/png": "img",
  "image/jpeg": "img",
  "image/gif": "img",
  "image/webp": "img",
  "application/pdf": "pdf",
  "application/x-directory": "dir",
}

function UserMessage(props: {
  message: UserMessage
  parts: Part[]
  onMouseUp: () => void
  index: number
  status?: "queued" | "steer"
  /** Le run a déjà répondu à ce prompt (tour clos) : plus rien n'est en cours d'injection. */
  answered?: boolean
}) {
  const ctx = use()
  const local = useLocal()
  const text = createMemo(() => {
    const texts = props.parts
      .map((x) => {
        if (x.type === "text" && !x.synthetic) {
          return x.text
        }
        return null
      })
      .filter(Boolean)
    return texts.join("\n\n")
  })
  // Un message sans texte visible (auto-continue synthétique, rappel de queue) n'a rien à annoter :
  // ses lignes d'injection et de garde-fous flottaient seules dans le fil.
  const hasContent = createMemo(() => text().length > 0)
  const files = createMemo(() => props.parts.flatMap((x) => (x.type === "file" ? [x] : [])))
  const { theme } = useTheme()
  const [hover, setHover] = createSignal(false)
  const queued = createMemo(() => props.status === "queued")
  const steer = createMemo(() => props.status === "steer")
  const color = createMemo(() => local.agent.color(props.message.agent))
  const queuedFg = createMemo(() => selectedForeground(theme, color()))
  const metadataVisible = createMemo(() => queued() || steer() || ctx.showTimestamps())

  return (
    <>
      <Show when={text()}>
        <box
          id={props.message.id}
          border={["left"]}
          borderColor={color()}
          customBorderChars={SplitBorder.customBorderChars}
          marginTop={props.index === 0 ? 0 : 1}
        >
          <box
            onMouseOver={() => {
              setHover(true)
            }}
            onMouseOut={() => {
              setHover(false)
            }}
            onMouseUp={props.onMouseUp}
            paddingTop={1}
            paddingBottom={1}
            paddingLeft={2}
            backgroundColor={hover() ? theme.backgroundElement : theme.backgroundPanel}
            flexShrink={0}
          >
            <text fg={theme.text}>{text()}</text>
            <Show when={files().length}>
              <box flexDirection="row" paddingBottom={metadataVisible() ? 1 : 0} paddingTop={1} gap={1} flexWrap="wrap">
                <For each={files()}>
                  {(file) => {
                    const bg = createMemo(() => {
                      if (file.mime.startsWith("image/")) return theme.accent
                      if (file.mime === "application/pdf") return theme.primary
                      return theme.secondary
                    })
                    return (
                      <text fg={theme.text}>
                        <span style={{ bg: bg(), fg: theme.background }}> {MIME_BADGE[file.mime] ?? file.mime} </span>
                        <span style={{ bg: theme.backgroundElement, fg: theme.textMuted }}> {file.filename} </span>
                      </text>
                    )
                  }}
                </For>
              </box>
            </Show>
            <Show
              when={queued() || steer()}
              fallback={
                <Show when={ctx.showTimestamps()}>
                  <text fg={theme.textMuted}>
                    <span style={{ fg: theme.textMuted }}>
                      {Locale.todayTimeOrDateTime(props.message.time.created)}
                    </span>
                  </text>
                </Show>
              }
            >
              <DeliveryBadge status={props.status} bg={color()} fg={queuedFg()} />
            </Show>
          </box>
        </box>
      </Show>
      <Instructions
        parts={props.parts}
        sessionID={props.message.sessionID}
        pending={props.status !== undefined}
        answered={props.answered}
        hasContent={hasContent()}
      />
      <Show when={hasContent()}>
        <Guards parts={props.parts} />
      </Show>
    </>
  )
}

/**
 * Les instructions chargées automatiquement (AGENTS.md global et projet, fichiers
 * `*.instructions.md`) sont injectées à **chaque étape** et persistées une fois par message
 * utilisateur, dans une part synthétique et ignorée — donc invisible dans le fil, alors que
 * c'est ce que l'agent relit à chaque tour. Elle revient ici sur une ligne, au cran bas
 * d'opacité : le statut s'anime tant que le tour tourne, et le dépliage donne les sources.
 */
// Reference mark : un renvoi, pas un fichier. Hors des plages de double largeur (0x1F300-0x1F9FF),
// donc une seule cellule — le bouclier emoji y tombait et decalait la ligne d'une colonne.
const INJECTION_ICON = "※"

function Instructions(props: { parts: Part[]; sessionID: string; pending?: boolean; answered?: boolean; hasContent?: boolean }) {
  const { theme } = useTheme()
  const sync = useSync()
  const renderer = useRenderer()
  const [open, setOpen] = createSignal(false)
  const [hover, setHover] = createSignal(false)
  const sources = createMemo(() => instructionSources(props.parts))
  const busy = createMemo(() => {
    const status = sync.data.session_status?.[props.sessionID]
    return status !== undefined && status.type !== "idle"
  })
  // Le spinner dit « les instructions entrent dans le contexte », rien de plus : dès que la
  // part qui les porte est écrite, l'injection est faite et l'animation s'arrête, même si la
  // réponse continue.
  const compaction = createMemo(() => props.parts.some((part) => part.type === "compaction"))
  const injecting = createMemo(() =>
    instructionsInjecting({
      sources: sources(),
      busy: busy(),
      compaction: compaction(),
      // Un prompt encore en file (QUEUED) ou qui part en steer n'est pas en cours
      // d'injection : le run ne l'a pas encore pris. La ligne s'affichait pourtant, et
      // son animation survivait à l'injection une fois le prompt servi par la file.
      pending: props.pending,
      answered: props.answered,
      hasContent: props.hasContent,
    }),
  )
  // Le glyphe du bloc cede sa place au spinner pendant l'injection : sinon la ligne porterait
  // l'animation et une icone figee qui la contredit.
  const heading = createMemo(() => instructionsHeading(sources().length))
  const expandable = createMemo(() => sources().length > 0)

  return (
    <Show when={injecting() || expandable()}>
      {/* Une ligne de respiration au-dessus : collée au panneau du prompt, la ligne se lisait
          comme sa dernière ligne au lieu d'un bloc à part. */}
      <box paddingLeft={3} marginTop={1} flexShrink={0}>
        <box
          flexDirection="row"
          gap={1}
          onMouseOver={() => setHover(true)}
          onMouseOut={() => setHover(false)}
          onMouseUp={() => {
            if (!expandable()) return
            if (renderer.getSelection()?.getSelectedText()) return
            setOpen((prev) => !prev)
          }}
        >
          <Show when={injecting()}>
            <Spinner color={theme.textLow} />
          </Show>
          {/* Le fond est sur le `text`, pas sur le `box` : sur le box il couvrait toute la largeur
              de la ligne, alors que l'affordance ne concerne que le libellé. La zone de clic reste
              celle du box, plus généreuse que le texte. */}
          <text fg={theme.textLow} bg={hover() ? theme.backgroundElement : undefined} wrapMode="none" truncate>
            {injecting() ? "" : `${INJECTION_ICON} `}
            {heading()} {expandable() ? (open() ? "▾" : "▸") : ""}
          </text>
        </box>
        <Show when={open()}>
          <For each={sources()}>
            {(source) => (
              <box paddingLeft={2} flexShrink={0}>
                <text fg={theme.textMuted} wrapMode="none" truncate>
                  {source.replace(/^Instructions from:\s*/, "")}
                </text>
              </box>
            )}
          </For>
        </Show>
      </box>
    </Show>
  )
}

/**
 * Les garde-fous qui ont tiré dans ce tour, dans une part synthétique et ignorée — donc
 * invisible dans le fil sans ce bloc. Même forme que la ligne d'instructions : une ligne au
 * cran bas d'opacité, dépliable pour lire la raison de chaque tir et son origine
 * (`global/` = répertoire de config, `workspace/` = dépôt).
 */
function Guards(props: { parts: Part[] }) {
  const { theme } = useTheme()
  const renderer = useRenderer()
  const [open, setOpen] = createSignal(false)
  const [hover, setHover] = createSignal(false)
  const firings = createMemo(() => guardFirings(props.parts))
  const expandable = createMemo(() => firings().length > 0)

  return (
    <Show when={expandable()}>
      <box paddingLeft={3} marginTop={1} flexShrink={0}>
        <box
          flexDirection="row"
          gap={1}
          onMouseOver={() => setHover(true)}
          onMouseOut={() => setHover(false)}
          onMouseUp={() => {
            if (!expandable()) return
            if (renderer.getSelection()?.getSelectedText()) return
            setOpen((prev) => !prev)
          }}
        >
          {/* Même contrat que la ligne d'instructions : fond sur le texte seulement. */}
          <text fg={theme.textLow} bg={hover() ? theme.backgroundElement : undefined} wrapMode="none" truncate>
            {`${GUARD_ICON} `}
            {guardsHeading(firings().length)} {open() ? "▾" : "▸"}
          </text>
        </box>
        <Show when={open()}>
          <For each={firings()}>
            {(firing) => (
              <box paddingLeft={2} flexShrink={0}>
                <text fg={theme.textMuted} wrapMode="none" truncate>
                  {guardLine(firing)}
                </text>
              </box>
            )}
          </For>
        </Show>
      </box>
    </Show>
  )
}

function AssistantMessage(props: { message: AssistantMessage; parts: Part[]; last: boolean }) {
  const ctx = use()
  const local = useLocal()
  const { theme } = useTheme()
  const sync = useSync()
  const messages = createMemo(() => sync.data.message[props.message.sessionID] ?? [])
  const model = createMemo(() => Model.name(ctx.providers(), props.message.providerID, props.message.modelID))

  const hasTools = createMemo(() => props.parts.some((part) => part.type === "tool" && !isHiddenTool(part.tool)))
  const final = createMemo(() => {
    return !hasTools() && props.message.finish && !["tool-calls", "unknown"].includes(props.message.finish)
  })

  const duration = createMemo(() => {
    if (!final()) return 0
    if (!props.message.time.completed) return 0
    const user = messages().find((x) => x.role === "user" && x.id === props.message.parentID)
    if (!user || !user.time) return 0
    return props.message.time.completed - user.time.created
  })

  const childShortcut = useCommandShortcut("session.child.first")

  const parts = () => (
    <>
      <For each={props.parts}>
        {(part, index) => {
          const component = createMemo(() => PART_MAPPING[part.type as keyof typeof PART_MAPPING])
          // Une part de garde est un TEXTE synthétique : rendue comme du texte, elle afficherait le
          // bloc « Guards fired » au milieu de la réponse. On la rend comme la ligne de gardes, à sa
          // place chronologique — c'est le message assistant du step où la garde a tiré.
          const isGuard = createMemo(
            () => part.type === "text" && part.metadata?.injection === "guard",
          )
          return (
            <>
              <Show
                when={isGuard()}
                fallback={
                  <Show when={component()}>
                    <Dynamic
                      last={index() === props.parts.length - 1}
                      component={component()}
                      part={part as any}
                      message={props.message}
                    />
                  </Show>
                }
              >
                <Guards parts={[part]} />
              </Show>
            </>
          )
        }}
      </For>
    </>
  )

  return (
    <>
      <Show when={props.message.summary} fallback={parts()}>
        <box marginTop={1} flexShrink={0}>
          <Show
            when={props.message.time.completed}
            fallback={
              <CompactionPending
                label="Compacting context"
                muted={theme.textMuted}
                rule={theme.textMuted}
                paddingLeft={3}
              />
            }
          >
            <CompactionDisclosure
              label="Compacted context"
              color={theme.text}
              muted={theme.textMuted}
              rule={theme.textMuted}
              hoverBg={theme.backgroundElement}
              paddingLeft={3}
            >
              {parts()}
            </CompactionDisclosure>
          </Show>
        </box>
      </Show>
      <Show
        when={props.parts.some(
          (x) =>
            x.type === "tool" &&
            x.tool === "task" &&
            (x.state.status === "pending" ||
              typeof (x.state.input as { description?: unknown } | undefined)?.description === "string"),
        )}
      >
        <box paddingTop={1} paddingLeft={3}>
          <text fg={theme.text}>
            {childShortcut()}
            <span style={{ fg: theme.textMuted }}> view subagents</span>
          </text>
        </box>
      </Show>
      <Show when={props.message.error && props.message.error.name !== "MessageAbortedError"}>
        <box
          border={["left"]}
          paddingTop={1}
          paddingBottom={1}
          paddingLeft={2}
          marginTop={1}
          backgroundColor={theme.backgroundPanel}
          customBorderChars={SplitBorder.customBorderChars}
          borderColor={theme.error}
        >
          <text fg={theme.textMuted}>{props.message.error?.data.message}</text>
        </box>
      </Show>
      <Switch>
        <Match when={(props.last && !props.message.finish) || final() || props.message.error?.name === "MessageAbortedError"}>
          <box paddingLeft={3}>
            <text marginTop={1}>
              <span
                style={{
                  fg:
                    props.message.error?.name === "MessageAbortedError"
                      ? theme.textMuted
                      : local.agent.color(props.message.agent),
                }}
              >
                ▣{" "}
              </span>{" "}
              <span style={{ fg: theme.text }}>{Locale.titlecase(props.message.mode)}</span>
              <span style={{ fg: theme.textMuted }}> · {model()}</span>
              <Show when={duration()}>
                <span style={{ fg: theme.textMuted }}> · {Locale.duration(duration())}</span>
              </Show>
              <Show when={props.message.error?.name === "MessageAbortedError"}>
                <span style={{ fg: theme.textMuted }}> · interrupted</span>
              </Show>
            </text>
          </box>
        </Match>
      </Switch>
    </>
  )
}

const PART_MAPPING = {
  text: TextPart,
  tool: ToolPart,
  reasoning: ReasoningPart,
}

function ReasoningPart(props: { last: boolean; part: ReasoningPart; message: AssistantMessage }) {
  const { theme } = useTheme()
  const ctx = use()
  // Collapsed by default in hide mode: a single line throughout, so the
  // layout never shifts. Click to open the full markdown block, click to close.
  const [expanded, setExpanded] = createSignal(false)

  const content = createMemo(() => {
    // OpenRouter encrypts some reasoning blocks; drop the placeholder.
    return props.part.text.replace("[REDACTED]", "").trim()
  })
  // Reasoning is finalized when the server sets `time.end` (see processor.ts).
  // Flips independently of the parent message completing.
  const isDone = createMemo(() => props.part.time.end !== undefined)

  // Real-time ticking for ongoing reasoning
  const [now, setNow] = createSignal(Date.now())

  createEffect(() => {
    if (isDone()) return
    const interval = setInterval(() => {
      setNow(Date.now())
    }, 250)
    onCleanup(() => clearInterval(interval))
  })

  const inMinimal = createMemo(() => ctx.thinkingMode() === "hide")
  const duration = createMemo(() => {
    const end = props.part.time.end
    return end === undefined
      ? Math.max(0, now() - props.part.time.start)
      : Math.max(0, end - props.part.time.start)
  })
  const summary = createMemo(() => reasoningSummary(content()))
  const syntax = createMemo(() => generateSubtleSyntax(theme))

  const toggle = () => {
    if (!inMinimal()) return
    setExpanded((prev) => !prev)
  }

  return (
    <Show when={content()}>
      <box id={"text-" + props.part.id} paddingLeft={3} marginTop={1} flexDirection="column" flexShrink={0}>
        <box onMouseUp={toggle}>
          <ReasoningHeader
            toggleable={inMinimal()}
            open={!inMinimal() || expanded()}
            done={isDone()}
            title={summary().title}
            duration={Locale.duration(duration())}
          />
        </box>
        <Show when={(!inMinimal() || expanded()) && summary().body}>
          <box paddingLeft={inMinimal() ? 2 : 0} marginTop={1}>
            <code
              filetype="markdown"
              drawUnstyledText={false}
              // Même règle que le texte : un raisonnement terminé n'a pas besoin du mode streaming.
              streaming={!isDone()}
              syntaxStyle={syntax()}
              content={summary().body}
              conceal={ctx.conceal()}
              fg={theme.textMuted}
            />
          </box>
        </Show>
      </box>
    </Show>
  )
}

function ReasoningHeader(props: {
  toggleable: boolean
  open: boolean
  done: boolean
  title: string | null
  duration?: string
}) {
  const { theme } = useTheme()
  // Le raisonnement garde sa teinte d'ambre — c'est ce qui le distingue d'une sortie d'outil —
  // mais à l'opacité « thinking » du thème, ouverte comme repliée : le `+`/`-` dit déjà l'état.
  const fg = () => RGBA.fromValues(theme.warning.r, theme.warning.g, theme.warning.b, theme.thinkingOpacity)

  return (
    <text fg={fg()} wrapMode="none">
      <Show when={props.toggleable}>
        <span>{props.open ? "- " : "+ "}</span>
      </Show>
      <span>{props.done ? "Thought" : "Thinking"}</span>
      <Show when={props.title || props.duration}>
        <span>: </span>
      </Show>
      <Show when={props.title}>
        <span>{props.title}</span>
      </Show>
      <Show when={props.duration}>
        <span>
          {props.title ? " · " : ""}
          {props.duration}
        </span>
      </Show>
    </text>
  )
}

function TextPart(props: { last: boolean; part: TextPart; message: AssistantMessage }) {
  const ctx = use()
  const { theme, syntax } = useTheme()
  // Le bloc markdown est ré-analysé EN ENTIER à chaque contenu reçu, donc le coût d'un delta suit
  // la longueur du texte déjà écrit, pas celle du delta. Mesuré le 2026-11-15 sur 2.4.45 : le
  // processus TUI tenait 0,65 s de CPU par fenêtre de 0,5 s (~130 % d'un cœur) avec la mémoire qui
  // doublait (1158 → 2443 Mo), alors que le serveur suivait son cours. Pendant le stream, le
  // contenu n'est donc poussé au markdown qu'au plus toutes les STREAM_RENDER_MS ; à la fin
  // (`time.end`), le texte complet est appliqué immédiatement. L'affichage prend au pire 100 ms de
  // retard, le texte final est identique.
  const STREAM_RENDER_MS = 100
  // Le coût d'un re-parse suit la longueur du texte, pas le delta : au-delà de quelques milliers de
  // caractères, rafraîchir 10×/s re-parse un pavé entier pour rien. La période s'allonge donc avec
  // le texte ; la fin du stream (`time.end`) applique toujours le texte complet immédiatement.
  const streamPeriod = () => (pending.length > 12_000 ? 250 : pending.length > 4_000 ? 150 : STREAM_RENDER_MS)
  const [shown, setShown] = createSignal(props.part.text.trim())
  let pending = shown()
  createEffect(() => {
    pending = props.part.text.trim()
    if (props.part.time?.end !== undefined) setShown(pending)
  })
  createEffect(() => {
    // Un timer par bloc n'a de sens QUE pendant le stream de ce bloc. Avant, il naissait au montage
    // et vivait jusqu'au démontage : mesuré le 2026-11-16, une session de 332 blocs gardait 332
    // timers de 100 ms (≈3 300 réveils/s, TUI à 15 % de CPU au repos) pour des textes figés.
    if (!needsStreamRefresh(props.part)) return
    let stopped = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const tick = () => {
      if (stopped) return
      if (shown() !== pending) setShown(pending)
      timer = setTimeout(tick, streamPeriod())
    }
    timer = setTimeout(tick, streamPeriod())
    onCleanup(() => {
      stopped = true
      if (timer) clearTimeout(timer)
    })
  })
  return (
    <Show when={shown()}>
      <box id={"text-" + props.part.id} paddingLeft={3} marginTop={1} flexShrink={0}>
        <markdown
          syntaxStyle={syntax()}
          // `streaming` seulement pendant le stream : un bloc terminé n'a rien à re-parser à chaque
          // frame (coût payé sur une fenêtre de 240-600 parts, mesuré le 2026-11-18).
          streaming={needsStreamRefresh(props.part)}
          internalBlockMode="top-level"
          content={shown()}
          tableOptions={{ style: "grid" }}
          conceal={ctx.conceal()}
          fg={theme.markdownText}
          bg={theme.background}
        />
      </box>
    </Show>
  )
}

// Pending messages moved to individual tool pending functions

function ToolPart(props: { last: boolean; part: ToolPart; message: AssistantMessage }) {
  const ctx = use()
  const sync = useSync()
  const { theme } = useTheme()

  // Hide tool if showDetails is false and tool completed successfully
  const shouldHide = createMemo(() => {
    // Bookkeeping tools are never part of the transcript, with or without details.
    if (isHiddenTool(props.part.tool)) return true
    if (ctx.showDetails()) return false
    if (props.part.state.status !== "completed") return false
    return true
  })

  const toolprops = {
    get metadata() {
      return props.part.state.status === "pending" ? {} : (props.part.state.metadata ?? {})
    },
    get input() {
      return props.part.state.input ?? {}
    },
    get output() {
      return props.part.state.status === "completed" ? props.part.state.output : undefined
    },
    get permission() {
      const permissions = sync.data.permission[props.message.sessionID] ?? []
      const permissionIndex = permissions.findIndex((x) => x.tool?.callID === props.part.callID)
      return permissions[permissionIndex]
    },
    get tool() {
      return props.part.tool
    },
    get part() {
      return props.part
    },
  }

  return (
    <Show when={!shouldHide()}>
      <Switch>
        <Match when={props.part.tool === "inspect_batch"}>
          {/* Give the batch block the same left gutter as the prose, at the call
              site: a gutter on the component's own root collapses its rows. */}
          <box paddingLeft={3} flexShrink={0}>
            <InspectBatchTree
              input={props.part.state.input}
              output={toolprops.output}
              metadata={toolprops.metadata}
              status={props.part.state.status}
              error={props.part.state.status === "error" ? props.part.state.error : undefined}
              color={theme.textLow}
              muted={theme.textMuted}
              success={theme.success}
              errorColor={theme.error}
            />
          </box>
        </Match>
        <Match when={props.part.tool === ShellID.ToolID}>
          <Shell {...toolprops} />
        </Match>
        <Match when={props.part.tool === "glob"}>
          <Glob {...toolprops} />
        </Match>
        <Match when={props.part.tool === "read"}>
          <Read {...toolprops} />
        </Match>
        <Match when={props.part.tool === "grep"}>
          <Grep {...toolprops} />
        </Match>
        <Match when={props.part.tool === "webfetch"}>
          <WebFetch {...toolprops} />
        </Match>
        <Match when={props.part.tool === "websearch"}>
          <WebSearch {...toolprops} />
        </Match>
        <Match when={props.part.tool === "write"}>
          <Write {...toolprops} />
        </Match>
        <Match when={props.part.tool === "edit"}>
          <Edit {...toolprops} />
        </Match>
        <Match when={props.part.tool === "task"}>
          <Task {...toolprops} />
        </Match>
        <Match when={props.part.tool === "apply_patch"}>
          <ApplyPatch {...toolprops} />
        </Match>
        <Match when={props.part.tool === "todowrite"}>
          <TodoWrite {...toolprops} />
        </Match>
        <Match when={props.part.tool === "question"}>
          <Question {...toolprops} />
        </Match>
        <Match when={props.part.tool === "skill"}>
          <Skill {...toolprops} />
        </Match>
        <Match when={true}>
          <GenericTool {...toolprops} />
        </Match>
      </Switch>
    </Show>
  )
}

type ToolProps<T> = {
  input: Partial<Tool.InferParameters<T>>
  metadata: Partial<Tool.InferMetadata<T>>
  permission: Record<string, any>
  tool: string
  output?: string
  part: ToolPart
}
function GenericTool(props: ToolProps<any>) {
  const { theme } = useTheme()
  const ctx = use()
  const output = createMemo(() => props.output?.trim() ?? "")
  const [expanded, setExpanded] = createSignal(false)
  const maxLines = 3
  const maxChars = createMemo(() => maxLines * Math.max(20, ctx.width - 6))
  const collapsed = createMemo(() => collapseToolOutput(output(), maxLines, maxChars()))
  const limited = createMemo(() => {
    if (expanded() || !collapsed().overflow) return output()
    return collapsed().output
  })

  return (
    <Show
      when={props.output && ctx.showGenericToolOutput()}
      fallback={
        <InlineTool icon="⚙" pending="Writing command..." complete={true} part={props.part}>
          {props.tool} {input(props.input)}
        </InlineTool>
      }
    >
      <BlockTool
        title={`# ${props.tool} ${input(props.input)}`}
        part={props.part}
        onClick={collapsed().overflow ? () => setExpanded((prev) => !prev) : undefined}
      >
        <box gap={1}>
          <text fg={theme.textLow}>{limited()}</text>
          <Show when={collapsed().overflow}>
            <text fg={theme.textMuted}>{expanded() ? "Click to collapse" : "Click to expand"}</text>
          </Show>
        </box>
      </BlockTool>
    </Show>
  )
}

function InlineTool(props: {
  icon: string
  iconColor?: RGBA
  complete: any
  pending: string
  spinner?: boolean
  children: JSX.Element
  part: ToolPart
  onClick?: () => void
}) {
  const [margin, setMargin] = createSignal(0)
  const { theme } = useTheme()
  const ctx = use()
  const sync = useSync()
  const renderer = useRenderer()
  const [hover, setHover] = createSignal(false)

  const permission = createMemo(() => {
    const callID = sync.data.permission[ctx.sessionID]?.at(0)?.tool?.callID
    if (!callID) return false
    return callID === props.part.callID
  })

  const fg = createMemo(() => {
    if (permission()) return theme.warning
    if (hover() && props.onClick) return theme.text
    if (props.complete) return theme.textMuted
    return theme.text
  })

  const error = createMemo(() => (props.part.state.status === "error" ? props.part.state.error : undefined))

  const denied = createMemo(
    () =>
      error()?.includes("QuestionRejectedError") ||
      error()?.includes("rejected permission") ||
      error()?.includes("specified a rule") ||
      error()?.includes("user dismissed"),
  )

  return (
    <box
      marginTop={margin()}
      paddingLeft={3}
      onMouseOver={() => props.onClick && setHover(true)}
      onMouseOut={() => setHover(false)}
      onMouseUp={() => {
        if (renderer.getSelection()?.getSelectedText()) return
        props.onClick?.()
      }}
      renderBefore={function () {
        const el = this as BoxRenderable
        const parent = el.parent
        if (!parent) {
          return
        }
        if (el.height > 1) {
          setMargin(1)
          return
        }
        const children = parent.getChildren()
        const index = children.indexOf(el)
        const previous = children[index - 1]
        if (!previous) {
          setMargin(0)
          return
        }
        if (previous.height > 1 || previous.id.startsWith("text-")) {
          setMargin(1)
          return
        }
      }}
    >
      <Switch>
        <Match when={props.spinner}>
          <Spinner color={fg()} children={props.children} />
        </Match>
        {/* Un outil en attente n'est pas une sortie statique : il tourne, donc il s'anime.
            Le "~" figé ne disait pas « en cours » et vieillissait mal. */}
        <Match when={!props.complete && !error()}>
          <Spinner color={fg()} children={props.pending} />
        </Match>
        <Match when={true}>
          <text
            paddingLeft={3}
            fg={fg()}
            attributes={denied() ? TextAttributes.STRIKETHROUGH : undefined}
            wrapMode="none"
            truncate
            flexShrink={1}
            minWidth={0}
          >
            <span style={{ fg: error() ? theme.error : props.iconColor }}>{error() ? "✗" : props.icon}</span>{" "}
            {error() && !props.complete ? props.pending : props.children}
          </text>
        </Match>
      </Switch>
    </box>
  )
}

function BlockTool(props: {
  title: string
  children: JSX.Element
  onClick?: () => void
  part?: ToolPart
  spinner?: boolean
}) {
  const { theme } = useTheme()
  const renderer = useRenderer()
  const [hover, setHover] = createSignal(false)
  const error = createMemo(() => (props.part?.state.status === "error" ? props.part.state.error : undefined))
  return (
    <box
      border={["left"]}
      paddingTop={1}
      paddingBottom={1}
      paddingLeft={2}
      marginTop={1}
      gap={1}
      backgroundColor={hover() ? theme.backgroundMenu : theme.backgroundPanel}
      customBorderChars={SplitBorder.customBorderChars}
      borderColor={theme.background}
      onMouseOver={() => props.onClick && setHover(true)}
      onMouseOut={() => setHover(false)}
      onMouseUp={() => {
        if (renderer.getSelection()?.getSelectedText()) return
        props.onClick?.()
      }}
    >
      <Show
        when={props.spinner}
        fallback={
          <text paddingLeft={3} fg={theme.textMuted}>
            <Show when={error()}>
              <span style={{ fg: theme.error }}>✗ </span>
            </Show>
            {props.title}
          </text>
        }
      >
        <Spinner color={theme.textMuted}>{props.title.replace(/^# /, "")}</Spinner>
      </Show>
      {props.children}
    </box>
  )
}

function Shell(props: ToolProps<typeof ShellTool>) {
  const { theme } = useTheme()
  const pathFormatter = usePathFormatter()
  const ctx = use()
  const isRunning = createMemo(() => props.part.state.status === "running")
  const output = createMemo(() => stripAnsi(props.metadata.output?.trim() ?? ""))
  const [expanded, setExpanded] = createSignal(false)
  // Plafond volontairement bas : moins de lignes rendues, moins de trame à charger, et une
  // sortie de commande se lit par son début — l'erreur, elle, apparaît en fin de sortie et
  // reste accessible d'un clic.
  const maxLines = 5
  const maxChars = createMemo(() => maxLines * Math.max(20, ctx.width - 6))
  const collapsed = createMemo(() => collapseToolOutputTail(output(), maxLines, maxChars()))
  const limited = createMemo(() => {
    if (expanded() || !collapsed().overflow) return output()
    return collapsed().output
  })
  // La commande est l'**instruction** : une seule ligne au repos, le reste derrière le même
  // clic que la sortie. Un script de 40 lignes ne doit pas charger la trame à lui seul.
  const command = createMemo(() => props.input.command ?? "")
  const commandLines = createMemo(() => command().split("\n").length)
  const commandPreview = createMemo(() => {
    if (expanded() || commandLines() < 2) return command()
    return `${command().split("\n")[0]} · +${commandLines() - 1} lines`
  })
  const truncated = createMemo(() => collapsed().overflow || commandLines() > 1)

  const workdirDisplay = createMemo(() => {
    const workdir = props.input.workdir
    if (!workdir || workdir === ".") return undefined
    return pathFormatter.format(workdir)
  })

  const title = createMemo(() => {
    const desc = props.input.description ?? "Shell"
    const wd = workdirDisplay()
    if (!wd) return `# ${desc}`
    if (desc.includes(wd)) return `# ${desc}`
    return `# ${desc} in ${wd}`
  })

  return (
    <Switch>
      <Match when={props.metadata.output !== undefined}>
        <BlockTool
          title={title()}
          part={props.part}
          spinner={isRunning()}
          onClick={truncated() ? () => setExpanded((prev) => !prev) : undefined}
        >
          <box gap={1}>
            <text fg={theme.text} wrapMode={expanded() ? "word" : "none"} truncate={!expanded()}>
              $ {commandPreview()}
            </text>
            <Show when={output()}>
              <text fg={theme.textLow}>{limited()}</text>
            </Show>
            <Show when={truncated()}>
              <text fg={theme.textMuted}>{expanded() ? "Click to collapse" : "Click to expand"}</text>
            </Show>
          </box>
        </BlockTool>
      </Match>
      <Match when={true}>
        <InlineTool icon="$" pending="Writing command..." complete={props.input.command} part={props.part}>
          {props.input.command}
        </InlineTool>
      </Match>
    </Switch>
  )
}

function Write(props: ToolProps<typeof WriteTool>) {
  const { theme, syntax } = useTheme()
  const pathFormatter = usePathFormatter()
  const code = createMemo(() => {
    if (!props.input.content) return ""
    return props.input.content
  })

  return (
    <Switch>
      <Match when={props.metadata.diagnostics !== undefined}>
        <BlockTool title={"# Wrote " + pathFormatter.format(props.input.filePath)} part={props.part}>
          <line_number fg={theme.textMuted} minWidth={3} paddingRight={1}>
            <code
              conceal={false}
              fg={theme.textLow}
              filetype={filetype(props.input.filePath!)}
              syntaxStyle={syntax()}
              content={code()}
            />
          </line_number>
          <Diagnostics diagnostics={props.metadata.diagnostics} filePath={props.input.filePath ?? ""} />
        </BlockTool>
      </Match>
      <Match when={true}>
        <InlineTool icon="←" pending="Preparing write..." complete={props.input.filePath} part={props.part}>
          Write {pathFormatter.format(props.input.filePath)}
        </InlineTool>
      </Match>
    </Switch>
  )
}

// A tool argument is only a string until the model emits something else: it has
// copied an elision marker back as a real argument, and rendering that object
// into a <text> node crashed the whole TUI. Display, never assume.
function toolText(value: unknown): string {
  return typeof value === "string" ? value : JSON.stringify(value)
}

function Glob(props: ToolProps<typeof GlobTool>) {
  const pathFormatter = usePathFormatter()
  return (
    <InlineTool icon="✱" pending="Finding files..." complete={props.input.pattern} part={props.part}>
      Glob "{toolText(props.input.pattern)}" <Show when={props.input.path}>in {pathFormatter.format(props.input.path)} </Show>
      <Show when={props.metadata.count}>
        ({props.metadata.count} {props.metadata.count === 1 ? "match" : "matches"})
      </Show>
    </InlineTool>
  )
}

function Read(props: ToolProps<typeof ReadTool>) {
  const { theme } = useTheme()
  const pathFormatter = usePathFormatter()
  const isRunning = createMemo(() => props.part.state.status === "running")
  const loaded = createMemo(() => {
    if (props.part.state.status !== "completed") return []
    if (props.part.state.time.compacted) return []
    const value = props.metadata.loaded
    if (!value || !Array.isArray(value)) return []
    return value.filter((p): p is string => typeof p === "string")
  })
  return (
    <>
      <InlineTool
        icon="→"
        pending="Reading file..."
        complete={props.input.filePath}
        spinner={isRunning()}
        part={props.part}
      >
        Read {pathFormatter.format(props.input.filePath)} {input(props.input, ["filePath"])}
      </InlineTool>
      <For each={loaded()}>
        {(filepath) => (
          <box paddingLeft={3}>
            <text paddingLeft={3} fg={theme.textMuted}>
              ↳ Loaded {pathFormatter.format(filepath)}
            </text>
          </box>
        )}
      </For>
    </>
  )
}

function Grep(props: ToolProps<typeof GrepTool>) {
  const pathFormatter = usePathFormatter()
  return (
    <InlineTool icon="✱" pending="Searching content..." complete={props.input.pattern} part={props.part}>
      Grep "{toolText(props.input.pattern)}" <Show when={props.input.path}>in {pathFormatter.format(props.input.path)} </Show>
      <Show when={props.metadata.matches}>
        ({props.metadata.matches} {props.metadata.matches === 1 ? "match" : "matches"})
      </Show>
    </InlineTool>
  )
}

function WebFetch(props: ToolProps<typeof WebFetchTool>) {
  return (
    <InlineTool icon="%" pending="Fetching from the web..." complete={props.input.url} part={props.part}>
      WebFetch {props.input.url}
    </InlineTool>
  )
}

function WebSearch(props: ToolProps<typeof WebSearchTool>) {
  const metadata = () => props.metadata as { numResults?: number; provider?: unknown }
  return (
    <InlineTool icon="◈" pending="Searching web..." complete={props.input.query} part={props.part}>
      {webSearchProviderLabel(metadata().provider)} "{props.input.query}"{" "}
      <Show when={metadata().numResults}>({metadata().numResults} results)</Show>
    </InlineTool>
  )
}

function Task(props: ToolProps<typeof TaskTool>) {
  const { navigate } = useRoute()
  const sync = useSync()

  onMount(() => {
    if (props.metadata.sessionId && !sync.data.message[props.metadata.sessionId]?.length)
      void sync.session.sync(props.metadata.sessionId)
  })

  const messages = createMemo(() => sync.data.message[props.metadata.sessionId ?? ""] ?? [])

  const tools = createMemo(() => {
    return messages().flatMap((msg) =>
      (sync.data.part[msg.id] ?? [])
        .filter((part): part is ToolPart => part.type === "tool" && !isHiddenTool(part.tool))
        .map((part) => ({ tool: part.tool, state: part.state })),
    )
  })

  const current = createMemo(() =>
    tools().findLast((x) => (x.state.status === "running" || x.state.status === "completed") && x.state.title),
  )

  const isRunning = createMemo(() => props.part.state.status === "running")

  const duration = createMemo(() => {
    const first = messages().find((x) => x.role === "user")?.time.created
    const assistant = messages().findLast((x) => x.role === "assistant")?.time.completed
    if (!first || !assistant) return 0
    return assistant - first
  })

  const followUp = createMemo(() => taskFollowUp(props.input.action))
  const completed = createMemo(() => props.part.state.status === "completed")

  const content = createMemo(() => {
    if (!props.input.description) return taskFollowUpText(props.input.action, completed())
    const description =
      props.metadata.background === true ? `${props.input.description} (background)` : props.input.description
    let content = [`${Locale.titlecase(props.input.subagent_type ?? "General")} Task — ${description}`]

    if (isRunning() && tools().length > 0) {
      // content[0] += ` · ${tools().length} toolcalls`
      if (current()) {
        const state = current()!.state
        const title = state.status === "running" || state.status === "completed" ? state.title : undefined
        content.push(`↳ ${Locale.titlecase(current()!.tool)} ${title}`)
      } else content.push(`↳ ${tools().length} toolcalls`)
    }

    if (props.part.state.status === "completed") {
      content.push(
        props.metadata.background === true
          ? `└ ${tools().length} toolcalls`
          : `└ ${tools().length} toolcalls · ${Locale.duration(duration())}`,
      )
    }

    return content.join("\n")
  })

  return (
    <InlineTool
      icon={taskFollowUpIcon(props.input.action, "⇢")}
      spinner={isRunning()}
      complete={props.input.description || !!followUp()}
      pending="Delegating..."
      part={props.part}
      onClick={() => {
        if (props.metadata.sessionId) {
          navigate({ type: "session", sessionID: props.metadata.sessionId })
        }
      }}
    >
      {content()}
    </InlineTool>
  )
}

function Edit(props: ToolProps<typeof EditTool>) {
  const ctx = use()
  const { theme, syntax } = useTheme()
  const pathFormatter = usePathFormatter()

  const view = createMemo(() => {
    const diffStyle = ctx.tui.diff_style
    if (diffStyle === "stacked") return "unified"
    // Default to "auto" behavior
    return ctx.width > 120 ? "split" : "unified"
  })

  const ft = createMemo(() => filetype(props.input.filePath))

  const diffContent = createMemo(() => props.metadata.diff)

  return (
    <Switch>
      <Match when={props.metadata.diff !== undefined}>
        <BlockTool title={"← Edit " + pathFormatter.format(props.input.filePath)} part={props.part}>
          <box paddingLeft={1}>
            <diff
              diff={diffContent()}
              view={view()}
              filetype={ft()}
              syntaxStyle={syntax()}
              showLineNumbers={true}
              width="100%"
              wrapMode={ctx.diffWrapMode()}
              fg={theme.textLow}
              addedBg={theme.diffAddedBg}
              removedBg={theme.diffRemovedBg}
              contextBg={theme.diffContextBg}
              addedSignColor={theme.diffHighlightAdded}
              removedSignColor={theme.diffHighlightRemoved}
              lineNumberFg={theme.diffLineNumber}
              lineNumberBg={theme.diffContextBg}
              addedLineNumberBg={theme.diffAddedLineNumberBg}
              removedLineNumberBg={theme.diffRemovedLineNumberBg}
            />
          </box>
          <Diagnostics diagnostics={props.metadata.diagnostics} filePath={props.input.filePath ?? ""} />
        </BlockTool>
      </Match>
      <Match when={true}>
        <InlineTool icon="←" pending="Preparing edit..." complete={props.input.filePath} part={props.part}>
          Edit {pathFormatter.format(props.input.filePath)} {input({ replaceAll: props.input.replaceAll })}
        </InlineTool>
      </Match>
    </Switch>
  )
}

function ApplyPatch(props: ToolProps<typeof ApplyPatchTool>) {
  const ctx = use()
  const { theme, syntax } = useTheme()
  const pathFormatter = usePathFormatter()

  const files = createMemo(() => props.metadata.files ?? [])

  const view = createMemo(() => {
    const diffStyle = ctx.tui.diff_style
    if (diffStyle === "stacked") return "unified"
    return ctx.width > 120 ? "split" : "unified"
  })

  function Diff(p: { diff: string; filePath: string }) {
    return (
      <box paddingLeft={1}>
        <diff
          diff={p.diff}
          view={view()}
          filetype={filetype(p.filePath)}
          syntaxStyle={syntax()}
          showLineNumbers={true}
          width="100%"
          wrapMode={ctx.diffWrapMode()}
          fg={theme.textLow}
          addedBg={theme.diffAddedBg}
          removedBg={theme.diffRemovedBg}
          contextBg={theme.diffContextBg}
          addedSignColor={theme.diffHighlightAdded}
          removedSignColor={theme.diffHighlightRemoved}
          lineNumberFg={theme.diffLineNumber}
          lineNumberBg={theme.diffContextBg}
          addedLineNumberBg={theme.diffAddedLineNumberBg}
          removedLineNumberBg={theme.diffRemovedLineNumberBg}
        />
      </box>
    )
  }

  function title(file: { type: string; relativePath: string; filePath: string; deletions: number }) {
    if (file.type === "delete") return "# Deleted " + file.relativePath
    if (file.type === "add") return "# Created " + file.relativePath
    if (file.type === "move") return "# Moved " + pathFormatter.format(file.filePath) + " → " + file.relativePath
    return "← Patched " + file.relativePath
  }

  return (
    <Switch>
      <Match when={files().length > 0}>
        <For each={files()}>
          {(file) => (
            <BlockTool title={title(file)} part={props.part}>
              <Show
                when={file.type !== "delete"}
                fallback={
                  <text fg={theme.diffRemoved}>
                    {`-${file.deletions} line${file.deletions !== 1 ? "s" : ""}`}
                  </text>
                }
              >
                <Diff diff={file.patch} filePath={file.filePath} />
                <Diagnostics diagnostics={props.metadata.diagnostics} filePath={file.movePath ?? file.filePath} />
              </Show>
            </BlockTool>
          )}
        </For>
      </Match>
      <Match when={true}>
        <InlineTool icon="%" pending="Preparing patch..." complete={false} part={props.part}>
          Patch
        </InlineTool>
      </Match>
    </Switch>
  )
}

function TodoWrite(props: ToolProps<typeof TodoWriteTool>) {
  return (
    <Switch>
      <Match when={props.metadata.todos?.length}>
        <BlockTool title="# Todos" part={props.part}>
          <box>
            <For each={props.metadata.todos ?? props.input.todos ?? []}>
              {(todo) => <TodoItem status={todo.status} content={todo.content} />}
            </For>
          </box>
        </BlockTool>
      </Match>
      <Match when={true}>
        <InlineTool icon="⚙" pending="Updating todos..." complete={false} part={props.part}>
          Updating todos...
        </InlineTool>
      </Match>
    </Switch>
  )
}

function Question(props: ToolProps<typeof QuestionTool>) {
  const { theme } = useTheme()
  const count = createMemo(() => props.input.questions?.length ?? 0)

  function format(answer?: ReadonlyArray<string>) {
    if (!answer?.length) return "(no answer)"
    return answer.join(", ")
  }

  return (
    <Switch>
      <Match when={props.metadata.answers}>
        <BlockTool title="# Questions" part={props.part}>
          <box gap={1}>
            <For each={props.input.questions ?? []}>
              {(q, i) => (
                <box flexDirection="column">
                  <text fg={theme.textMuted}>{q.question}</text>
                  <text fg={theme.text}>{format(props.metadata.answers?.[i()])}</text>
                </box>
              )}
            </For>
          </box>
        </BlockTool>
      </Match>
      <Match when={true}>
        <InlineTool icon="→" pending="Asking questions..." complete={count()} part={props.part}>
          {`Asked ${count()} question${count() !== 1 ? "s" : ""}`}
        </InlineTool>
      </Match>
    </Switch>
  )
}

function Skill(props: ToolProps<typeof SkillTool>) {
  return (
    <InlineTool icon="→" pending="Loading skill..." complete={props.input.name} part={props.part}>
      Skill "{props.input.name}"
    </InlineTool>
  )
}

function Diagnostics(props: { diagnostics?: Record<string, Record<string, any>[]>; filePath: string }) {
  const { theme } = useTheme()
  const errors = createMemo(() => {
    const normalized = Filesystem.normalizePath(props.filePath)
    const arr = props.diagnostics?.[normalized] ?? []
    return arr.filter((x) => x.severity === 1).slice(0, 3)
  })

  return (
    <Show when={errors().length}>
      <box>
        <For each={errors()}>
          {(diagnostic) => (
            <text fg={theme.error}>
              Error [{diagnostic.range.start.line + 1}:{diagnostic.range.start.character + 1}] {diagnostic.message}
            </text>
          )}
        </For>
      </box>
    </Show>
  )
}

function input(input: Record<string, any>, omit?: string[]): string {
  const primitives = Object.entries(input).filter(([key, value]) => {
    if (omit?.includes(key)) return false
    return typeof value === "string" || typeof value === "number" || typeof value === "boolean"
  })
  if (primitives.length === 0) return ""
  return `[${primitives.map(([key, value]) => `${key}=${value}`).join(", ")}]`
}

function filetype(input?: string) {
  if (!input) return "none"
  const ext = path.extname(input)
  const language = LANGUAGE_EXTENSIONS[ext]
  if (["typescriptreact", "javascriptreact", "javascript"].includes(language)) return "typescript"
  return language
}
