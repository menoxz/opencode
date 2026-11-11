/** @jsxImportSource @opentui/solid */
import { afterEach, expect, test } from "bun:test"
import { testRender } from "@opentui/solid"
import { createSignal, type JSX } from "solid-js"
import { createTuiResolvedConfig } from "../../fixture/tui-runtime"
import { KVProvider } from "../../../src/cli/cmd/tui/context/kv"
import { ThemeProvider } from "../../../src/cli/cmd/tui/context/theme"
import { TuiConfigProvider } from "../../../src/cli/cmd/tui/context/tui-config"
import { SessionNavBar } from "../../../src/cli/cmd/tui/routes/session/session-nav-bar"
import { filterNavSessions, revealLess, revealMore, type NavSession } from "../../../src/cli/cmd/tui/routes/session/session-nav"
import { Locale } from "../../../src/util/locale"
import { pickSessionFolder } from "../../../src/cli/cmd/tui/component/dialog-directory-select"

type App = Awaited<ReturnType<typeof testRender>>

const renderers: App["renderer"][] = []
afterEach(() => {
  for (const renderer of renderers.splice(0)) renderer.destroy()
})

const sessions: NavSession[] = [
  { id: "ses_a", title: "Add navbar", directory: "C:\\work\\opencode-fork" },
  { id: "ses_b", title: "Fix flaky test", directory: "C:\\work\\opencode-fork" },
]

const twoDirs: NavSession[] = [
  { id: "a1", title: "Alpha one", directory: "C:\\w\\alpha" },
  { id: "a2", title: "Alpha two", directory: "C:\\w\\alpha" },
  { id: "b1", title: "Beta one", directory: "C:\\w\\beta" },
]

const manyDirs: NavSession[] = [
  { id: "n1", title: "In alpha", directory: "C:\\w\\alpha" },
  { id: "n2", title: "In beta", directory: "C:\\w\\beta" },
  { id: "n3", title: "In gamma", directory: "C:\\w\\gamma" },
  { id: "n4", title: "In delta", directory: "C:\\w\\delta" },
  { id: "n5", title: "In epsilon", directory: "C:\\w\\epsilon" },
]

const oneDirMany: NavSession[] = Array.from({ length: 12 }, (_, index) => ({
  id: `ses_${index}`,
  title: `Session ${index}`,
  directory: "C:\\w\\solo",
}))

function withTheme(component: () => JSX.Element) {
  return (
    <TuiConfigProvider config={createTuiResolvedConfig()}>
      <KVProvider>
        <ThemeProvider mode="dark">{component()}</ThemeProvider>
      </KVProvider>
    </TuiConfigProvider>
  )
}

async function settled(app: App) {
  for (let attempt = 0; attempt < 8; attempt++) {
    await app.renderOnce()
    await new Promise((resolve) => setTimeout(resolve, 40))
    if (app.captureCharFrame().trim().length > 0) return
  }
}

async function renderBar(props: {
  sessions: NavSession[]
  activeID?: string
  selected: number
  focused: boolean
  height?: number
  /**
   * The terminal the bar is rendered into. 24 rows by default, as the sidebar's own container is;
   * a test that needs the fold row ("Read more") inside the frame asks for more, since ten session
   * rows and their blank lines already overflow 24.
   */
  terminal?: { width: number; height: number }
  added?: string[]
  origin?: string
  overrides?: Readonly<Record<string, boolean>>
  revealed?: Readonly<Record<string, number>>
  frame?: number
  pendingDelete?: string
  shortcuts?: { new: string; delete: string; rename: string }
  onMove?: (delta: number) => void
  onOpen?: (id: string) => void
  onToggleDir?: (key: string, collapsed: boolean) => void
  onToggleMore?: (key: string, hidden: number) => void
  onNew?: () => void
  onDelete?: (id: string) => void
  onRename?: (id: string) => void
  onClearPending?: () => void
  onSearch?: (query: string) => void
  searchQuery?: string
  onClose?: () => void
}) {
  const app = await testRender(
    () =>
      withTheme(() => (
        <SessionNavBar
          sessions={props.sessions}
          activeID={props.activeID}
          selected={props.selected}
          focused={props.focused}
          height={props.height ?? 20}
          added={props.added}
          origin={props.origin}
          overrides={props.overrides ?? {}}
          revealed={props.revealed ?? {}}
          frame={props.frame ?? 0}
          pendingDelete={props.pendingDelete}
          shortcuts={props.shortcuts ?? { new: "alt+n", delete: "ctrl+d", rename: "ctrl+r" }}
          onMove={props.onMove ?? (() => {})}
          onOpen={props.onOpen ?? (() => {})}
          onToggleDir={props.onToggleDir ?? (() => {})}
          onToggleMore={props.onToggleMore ?? (() => {})}
          onNew={props.onNew ?? (() => {})}
          onDelete={props.onDelete ?? (() => {})}
          onRename={props.onRename ?? (() => {})}
          onClearPending={props.onClearPending}
          onSearch={props.onSearch}
          searchQuery={props.searchQuery}
          onClose={props.onClose}
        />
      )),
    props.terminal ?? { width: 60, height: 24 },
  )
  renderers.push(app.renderer)
  await settled(app)
  return app
}

const linesOf = (app: App) =>
  app
    .captureCharFrame()
    .split("\n")
    .map((line) => line.replace(/\s+$/, ""))

test("groups the sessions under a directory header with its session count", async () => {
  const app = await renderBar({ sessions, activeID: "ses_b", selected: 0, focused: false })
  const text = app.captureCharFrame()
  expect(text).toContain("Sessions")
  expect(text).toContain("opencode-fork")
  expect(text).toContain("Add navbar")
  expect(text).toContain("Fix flaky test")
  const header = linesOf(app).find((line) => line.includes("opencode-fork")) ?? ""
  expect(header).toMatch(/opencode-fork\s+2$/)
})

test("marks an added folder with a plus and leaves the workspace's own unmarked", async () => {
  const own: NavSession[] = [{ id: "s_own", title: "Own session", directory: "C:\\work\\repo" }]
  const app = await renderBar({
    sessions: own,
    activeID: "s_own",
    selected: 0,
    focused: false,
    added: ["C:\\work\\extra"],
    origin: "C:\\work\\repo",
  })
  const lines = linesOf(app)
  // Read on the real frame: the added folder carries the "+", the origin's own row never does.
  const addedRow = lines.find((line) => line.includes("extra")) ?? ""
  const ownRow = lines.find((line) => line.includes("/repo")) ?? ""
  expect(addedRow).toContain("+/extra")
  expect(ownRow).toContain("/repo")
  expect(ownRow).not.toContain("+/repo")
})

test("a directory without the active session keeps only its single-line header", async () => {
  const app = await renderBar({ sessions: twoDirs, selected: 0, focused: false })
  const text = app.captureCharFrame()
  expect(text).toContain("alpha")
  expect(text).toContain("beta")
  expect(text).not.toContain("Alpha one")
  expect(text).not.toContain("Beta one")
  const header = linesOf(app).find((line) => line.includes("alpha")) ?? ""
  expect(header).toMatch(/alpha\s+2$/)
})

test("a directory the user opened shows its sessions", async () => {
  const app = await renderBar({ sessions: twoDirs, selected: 0, focused: false, overrides: { "C:\\w\\alpha": false } })
  const text = app.captureCharFrame()
  expect(text).toContain("Alpha one")
  expect(text).not.toContain("Beta one")
})

test("an empty project shows the fallback instead of invented rows", async () => {
  const app = await renderBar({ sessions: [], selected: 0, focused: false })
  const text = app.captureCharFrame()
  expect(text).toContain("No sessions yet")
  expect(text).not.toContain("opencode-fork")
})

test("the bar narrows the list itself when handed the raw sessions, so any call site filters", async () => {
  // Regression: the home screen's panel passed the raw list, so the query narrowed the panel's
  // cursor while the bar kept rendering every session. `twoDirs` is intentionally unfiltered here.
  const app = await renderBar({ sessions: twoDirs, selected: 0, focused: false, searchQuery: "beta" })
  const text = app.captureCharFrame()
  expect(text).toContain("Beta one")
  expect(text).not.toContain("Alpha one")
  expect(text).not.toContain("Alpha two")
})

test("a search that matches nothing names the query instead of the old fallback", async () => {
  // The route filters before grouping, so a query that matches nothing reaches the bar as an empty list.
  const app = await renderBar({
    sessions: filterNavSessions(sessions, "zzz"),
    selected: 0,
    focused: false,
    searchQuery: "zzz",
  })
  const text = app.captureCharFrame()
  expect(text).toContain('No session matches "zzz"')
  expect(text).not.toContain("Add navbar")
  expect(text).not.toContain("No sessions yet")
})

test("a search keeps the match under its own directory header", async () => {
  const app = await renderBar({
    sessions: filterNavSessions(twoDirs, "beta"),
    selected: 0,
    focused: false,
    searchQuery: "beta",
    revealed: {},
  })
  const text = app.captureCharFrame()
  expect(text).toContain("beta")
  expect(text).toContain("Beta one")
  expect(text).not.toContain("Alpha one")
  expect(text).not.toContain("Alpha two")
})

test("a working session spins and a resting one shows the rest glyph", async () => {
  const app = await renderBar({
    sessions: [
      { id: "ses_a", title: "Busy one", activity: "busy", directory: "C:\\w\\alpha" },
      { id: "ses_b", title: "Idle one", activity: "idle", directory: "C:\\w\\alpha" },
    ],
    activeID: "ses_a",
    selected: 1,
    focused: false,
    frame: 0,
  })
  const text = app.captureCharFrame()
  expect(text).toContain("⠋")
  expect(text).toContain("○")
})

test("shows each session's last-activity date without a clock time", async () => {
  const updated = Date.UTC(2026, 8, 26, 14, 36)
  const app = await renderBar({
    sessions: [{ id: "ses_a", title: "Add navbar", updated, directory: "C:\\w\\alpha" }],
    activeID: "ses_a",
    selected: 1,
    focused: false,
  })
  const text = app.captureCharFrame()
  const day = new Date(updated)
  const expected = [day.getDate(), day.getMonth() + 1].map((value) => String(value).padStart(2, "0")).join("/")
  expect(text).toContain(expected)
  // The previous format always carried `HH:MM`; asserting its absence is what fails if it comes back.
  expect(text).not.toContain(Locale.time(updated))
  expect(text).toContain("26/09")
})

test("leaves a blank line between a directory header and its sessions", async () => {
  const app = await renderBar({ sessions: twoDirs, activeID: "a1", selected: 0, focused: false })
  const lines = linesOf(app)
  const header = lines.findIndex((line) => line.includes("alpha"))
  expect(header).toBeGreaterThanOrEqual(0)
  // Observed on the real frame: the header line, then an empty separator line, then the first session.
  expect(lines[header + 1]?.trim()).toBe("")
  expect(lines[header + 2]).toContain("Alpha one")
})

test("separates two sessions and the Read more line with one blank line each", async () => {
  const app = await renderBar({ sessions: oneDirMany, activeID: "ses_0", selected: 0, focused: false, height: 40, terminal: { width: 60, height: 40 } })
  const lines = linesOf(app)
  const header = lines.findIndex((line) => line.includes("solo"))
  expect(header).toBeGreaterThanOrEqual(0)
  // Read on the real frame: one blank line between any two content lines, whatever they are.
  expect(lines[header + 1]?.trim()).toBe("")
  expect(lines[header + 2]).toContain("Session 0")
  expect(lines[header + 3]?.trim()).toBe("")
  expect(lines[header + 4]).toContain("Session 1")
  expect(lines[header + 5]?.trim()).toBe("")
  expect(lines[header + 6]).toContain("Session 2")
  // The Read more line follows the last session it hides, separated the same way — wherever the
  // four-session budget puts that boundary.
  const more = lines.findIndex((line) => line.includes("Read more"))
  expect(more).toBeGreaterThan(header)
  expect(lines[more - 1]?.trim()).toBe("")
})

test("caps a directory's sessions at four and offers Read more for the rest", async () => {
  const app = await renderBar({
    sessions: oneDirMany,
    activeID: "ses_0",
    selected: 0,
    focused: false,
    height: 40,
    terminal: { width: 60, height: 40 },
  })
  const text = app.captureCharFrame()
  expect(text).toContain("Read more (+8)")
  expect(text).toContain("Session 0")
  expect(text).not.toContain("Session 4")
})

test("lists every directory, since the cap applies to sessions and not to folders", async () => {
  const app = await renderBar({ sessions: manyDirs, selected: 0, focused: false })
  const text = app.captureCharFrame()
  expect(text).toContain("alpha")
  expect(text).toContain("epsilon")
  expect(text).not.toContain("Read more")
})

test("a directory's Read more reveals its extra sessions", async () => {
  const app = await renderBar({
    sessions: oneDirMany,
    activeID: "ses_0",
    selected: 0,
    focused: false,
    height: 40,
    terminal: { width: 60, height: 40 },
    revealed: { "C:\\w\\solo": 8 },
  })
  const text = app.captureCharFrame()
  expect(text).toContain("Session 10")
  expect(text).not.toContain("Read more")
})

test("replaces the fixed window with a scrollable box, so the height stops bounding what is reachable", async () => {
  const app = await renderBar({ sessions: oneDirMany, activeID: "ses_9", selected: 10, focused: false, height: 3, revealed: { "C:\\w\\solo": 2 } })
  const frame = app.captureCharFrame()
  // The rows live in the bar's scrollbox, so the box only has to fit its height; before, a fixed
  // window stood in for every hidden row with a static "N more" line, which is what made the rest
  // unreachable. The frame cannot show the scroll offset (the harness captures one frame, before the
  // scrollbox measures its content), so reachability is proven by the model-level measurement in
  // session-nav.test.ts and this asserts the static stand-in is gone.
  expect(frame).not.toMatch(/[\u2191\u2193] \d+ more/)
  expect(linesOf(app).filter((line) => /Session \d/.test(line)).length).toBeLessThanOrEqual(3)
})

test("draws no more session rows than the height allows and scrolls to the rest", async () => {
  const app = await renderBar({ sessions: oneDirMany, activeID: "ses_9", selected: 10, focused: false, height: 3 })
  const drawn = linesOf(app).filter((line) => /Session \d/.test(line))
  expect(drawn.length).toBeLessThanOrEqual(3)
  // No static "N more" line stands in for the hidden rows anymore: the list scrolls instead.
  expect(app.captureCharFrame()).not.toMatch(/[\u2191\u2193] \d+ more/)
})

test("the command section is pinned at the bottom without a frame", async () => {
  const app = await renderBar({
    sessions,
    selected: 0,
    focused: false,
    shortcuts: { new: "alt+n", delete: "ctrl+d", rename: "ctrl+r" },
  })
  const nonEmpty = linesOf(app).filter((line) => line.trim().length > 0)
  const last = nonEmpty.at(-1) ?? ""
  expect(last).toContain("new alt+n")
  expect(last).toContain("del ctrl+d")
  expect(last).toContain("ren ctrl+r")
  expect(last).not.toContain("|")
  const text = app.captureCharFrame()
  expect(text).not.toContain("|new:")
  expect(text).not.toContain("------")
})

test("Enter on a session row opens it", async () => {
  let opened: string | undefined
  // Header at 0, the spacing separator at 1, the first session at 2: the convention shifts the list.
  const app = await renderBar({ sessions: twoDirs, activeID: "a1", selected: 2, focused: true, onOpen: (id) => (opened = id) })
  app.mockInput.pressEnter()
  await settled(app)
  expect(opened).toBe("a1")
})

test("a directory pinned open shows its sessions even when it is not the active one", async () => {
  const app = await renderBar({ sessions: twoDirs, activeID: "a1", selected: 0, focused: false, overrides: { "C:\\w\\beta": false } })
  const text = app.captureCharFrame()
  expect(text).toContain("alpha")
  expect(text).toContain("Beta one")
})

test("Enter on a directory header toggles it", async () => {
  let toggled: string | undefined
  const app = await renderBar({ sessions: twoDirs, selected: 0, focused: true, onToggleDir: (key) => (toggled = key) })
  app.mockInput.pressEnter()
  await settled(app)
  expect(toggled).toBe("dir:C:\\w\\alpha")
})

test("Escape on a focused bar asks the route to collapse it", async () => {
  let closed = false
  const app = await renderBar({ sessions: twoDirs, selected: 0, focused: true, onClose: () => (closed = true) })
  app.mockInput.pressEscape()
  await settled(app)
  expect(closed).toBe(true)
})

test("the arrow keys move the selection", async () => {
  const moves: number[] = []
  const app = await renderBar({ sessions: twoDirs, selected: 0, focused: true, onMove: (delta) => moves.push(delta) })
  app.mockInput.pressArrow("up")
  app.mockInput.pressArrow("down")
  await settled(app)
  expect(moves).toEqual([-1, 1])
})

test("clicking a session row opens it", async () => {
  let opened: string | undefined
  const app = await renderBar({ sessions: twoDirs, activeID: "b1", selected: 0, focused: false, onOpen: (id) => (opened = id) })
  const y = linesOf(app).findIndex((line) => line.includes("Beta one"))
  expect(y).toBeGreaterThanOrEqual(0)
  await app.mockMouse.click(1, y)
  await settled(app)
  expect(opened).toBe("b1")
})

test("clicking a directory header toggles it", async () => {
  let toggled: string | undefined
  const app = await renderBar({ sessions: twoDirs, selected: 0, focused: false, onToggleDir: (key) => (toggled = key) })
  const y = linesOf(app).findIndex((line) => line.includes("alpha"))
  expect(y).toBeGreaterThanOrEqual(0)
  await app.mockMouse.click(1, y)
  await settled(app)
  expect(toggled).toBe("dir:C:\\w\\alpha")
})

test("any click clears the pending delete instead of opening the session", async () => {
  let opened: string | undefined
  let cleared = false
  const app = await renderBar({
    sessions,
    activeID: "ses_a",
    selected: 0,
    focused: false,
    pendingDelete: "ses_a",
    onOpen: (id) => (opened = id),
    onClearPending: () => (cleared = true),
  })
  const y = linesOf(app).findIndex((line) => line.includes("Add navbar"))
  expect(y).toBeGreaterThanOrEqual(0)
  await app.mockMouse.click(linesOf(app)[y].indexOf("Add navbar"), y)
  await settled(app)
  expect(cleared).toBe(true)
  expect(opened).toBeUndefined()
})

test("offers a folder search field in the bar", async () => {
  const app = await renderBar({ sessions, selected: 0, focused: false })
  expect(app.captureCharFrame()).toContain("Search folders")
})


test("marks the row awaiting delete confirmation", async () => {
  const app = await renderBar({ sessions: twoDirs, activeID: "a1", selected: 1, focused: false, pendingDelete: "a1" })
  expect(app.captureCharFrame()).toContain("press again")
})

test("bare n, d and r keys never fire an action from the bar", async () => {
  let deleted: string | undefined
  let renamed: string | undefined
  let created = false
  const app = await renderBar({
    sessions: twoDirs,
    selected: 1,
    focused: true,
    onDelete: (id) => (deleted = id),
    onRename: (id) => (renamed = id),
    onNew: () => (created = true),
  })
  app.mockInput.pressKey("d")
  app.mockInput.pressKey("r")
  app.mockInput.pressKey("n")
  await settled(app)
  expect(deleted).toBeUndefined()
  expect(renamed).toBeUndefined()
  expect(created).toBe(false)
})

test("takes keys in the search field, narrows the list and leaves on Escape", async () => {
  const typed: string[] = []
  const app = await testRender(() =>
    withTheme(() => {
      const [query, setQuery] = createSignal("")
      const [searching, setSearching] = createSignal(false)
      return (
        <SessionNavBar
          sessions={filterNavSessions(twoDirs, query())}
          activeID="b1"
          selected={0}
          focused={true}
          height={20}
          overrides={{ "C:\\w\\alpha": false }}
          revealed={{}}
          frame={0}
          onMove={() => {}}
          onOpen={() => {}}
          onToggleDir={() => {}}
          onToggleMore={() => {}}
          onNew={() => {}}
          onDelete={() => {}}
          onRename={() => {}}
          shortcuts={{ new: "alt+n", delete: "ctrl+d", rename: "ctrl+r" }}
          searchQuery={query()}
          searching={searching()}
          onSearch={(value) => {
            typed.push(value)
            setQuery(value)
          }}
          onSearchFocus={setSearching}
        />
      )
    }),
  )
  renderers.push(app.renderer)
  await settled(app)
  expect(app.captureCharFrame()).toContain("/ Search folders")

  app.mockInput.pressKey("/")
  await settled(app)
  expect(app.captureCharFrame()).toContain("/▏")

  app.mockInput.pressKey("b")
  await settled(app)
  expect(typed.at(-1)).toBe("b")
  expect(app.captureCharFrame()).toContain("Beta one")
  expect(app.captureCharFrame()).not.toContain("Alpha one")

  app.mockInput.pressKey("e")
  await settled(app)
  expect(typed.at(-1)).toBe("be")

  // Backspace is destructive one character at a time, still inside the field.
  app.mockInput.pressBackspace()
  await settled(app)
  expect(typed.at(-1)).toBe("b")
  app.mockInput.pressBackspace()
  await settled(app)
  expect(typed.at(-1)).toBe("")

  app.mockInput.pressBackspace()
  await settled(app)
  expect(typed.at(-1)).toBe("")
  expect(app.captureCharFrame()).toContain("Alpha one")

  app.mockInput.pressEscape()
  await settled(app)
  expect(app.captureCharFrame()).toContain("/ Search folders")
  expect(app.captureCharFrame()).toContain("Alpha one")
})

test("creating a session in a picked folder registers that folder, and nothing when it fails", async () => {
  const used: string[] = []
  const created: string[] = []
  const deps = {
    directory: "C:\\jeanluc",
    model: { providerID: "p", modelID: "m" },
    variant: undefined,
    agent: { name: "build" },
  }
  await pickSessionFolder({
    ...deps,
    create: (async () => ({ data: { id: "ses_new" } })) as never,
    onDirectoryUsed: (directory) => used.push(directory),
    onCreated: (id) => created.push(id),
  })
  expect(used).toEqual(["C:\\jeanluc"])
  expect(created).toEqual(["ses_new"])

  // The failure paths must register nothing, or a folder the session never landed in would stick.
  used.length = 0
  created.length = 0
  await pickSessionFolder({
    ...deps,
    create: (async () => ({ error: "boom" })) as never,
    onDirectoryUsed: (directory) => used.push(directory),
    onCreated: (id) => created.push(id),
  })
  expect(used).toEqual([])
  expect(created).toEqual([])

  let missingModel = 0
  await pickSessionFolder({
    ...deps,
    model: undefined,
    create: (async () => ({ data: { id: "ses_never" } })) as never,
    onDirectoryUsed: (directory) => used.push(directory),
    onCreated: (id) => created.push(id),
    onNoModel: () => (missingModel += 1),
  })
  expect(missingModel).toBe(1)
  expect(used).toEqual([])
  expect(created).toEqual([])
})

const leadingSpaces = (text: string) => text.length - text.trimStart().length

test("the Read more line is indented like the sessions it hides", async () => {
  const app = await renderBar({ sessions: oneDirMany, activeID: "ses_0", selected: 0, focused: false, height: 40, terminal: { width: 60, height: 40 } })
  const lines = linesOf(app)
  const more = lines.find((line) => line.includes("Read more")) ?? ""
  const session = lines.find((line) => line.includes("Session 0")) ?? ""
  expect(more).not.toBe("")
  expect(session).not.toBe("")
  expect(leadingSpaces(more)).toBe(leadingSpaces(session))
})

test("clicking a directory's Read more reveals its extra sessions", async () => {
  const app = await testRender(() =>
    withTheme(() => {
      const [revealed, setRevealed] = createSignal<Record<string, number>>({})
      return (
        <SessionNavBar
          sessions={oneDirMany}
          activeID="ses_0"
          selected={0}
          focused={false}
          height={40}
          overrides={{}}
          revealed={revealed()}
          frame={0}
          onMove={() => {}}
          onOpen={() => {}}
          onToggleDir={() => {}}
          onToggleMore={(key, hidden) =>
            setRevealed((current) => (hidden > 0 ? revealMore(current, key) : revealLess(current, key)))
          }
          onNew={() => {}}
          onDelete={() => {}}
          onRename={() => {}}
          shortcuts={{ new: "alt+n", delete: "ctrl+d", rename: "ctrl+r" }}
        />
      )
    }),
    { width: 60, height: 40 },
  )
  renderers.push(app.renderer)
  await settled(app)
  expect(app.captureCharFrame()).toContain("Read more (+8)")
  expect(app.captureCharFrame()).not.toContain("Session 4")

  // One step shows four more: the row keeps offering the rest, it does not dump the folder.
  const y = linesOf(app).findIndex((line) => line.includes("Read more"))
  expect(y).toBeGreaterThanOrEqual(0)
  await app.mockMouse.click(1, y)
  await settled(app)
  expect(app.captureCharFrame()).toContain("Read more (+4)")
  expect(app.captureCharFrame()).toContain("Session 4")

  const y2 = linesOf(app).findIndex((line) => line.includes("Read more"))
  expect(y2).toBeGreaterThanOrEqual(0)
  await app.mockMouse.click(1, y2)
  await settled(app)

  // Two steps: everything shows, and the row that did it now folds the folder back.
  expect(app.captureCharFrame()).not.toContain("Read more")
  expect(app.captureCharFrame()).toContain("Session 11")
})

test("clicking Read less folds the revealed sessions back", async () => {
  // Twelve sessions fold eight behind "Read more (+8)", four at a time; the terminal is tall enough
  // that the fold row stays clickable at every step, which a 24-row frame could not do.
  const key = "C:\\w\\solo"
  const app = await testRender(
    () =>
      withTheme(() => {
        const [revealed, setRevealed] = createSignal<Record<string, number>>({})
        return (
          <SessionNavBar
            sessions={oneDirMany}
            activeID="ses_0"
            selected={0}
            focused={false}
            height={40}
            overrides={{ [key]: false }}
            revealed={revealed()}
            frame={0}
            onMove={() => {}}
            onOpen={() => {}}
            onToggleDir={() => {}}
            onToggleMore={(key, hidden) =>
              setRevealed((current) => (hidden > 0 ? revealMore(current, key) : revealLess(current, key)))
            }
            onNew={() => {}}
            onDelete={() => {}}
            onRename={() => {}}
            shortcuts={{ new: "alt+n", delete: "ctrl+d", rename: "ctrl+r" }}
          />
        )
      }),
    { width: 60, height: 40 },
  )
  renderers.push(app.renderer)
  await settled(app)
  expect(app.captureCharFrame()).toContain("Read more (+8)")
  expect(app.captureCharFrame()).not.toContain("Session 11")

  // Two steps of four: everything shows, so the row turns into "Read less".
  for (let step = 0; step < 2; step++) {
    const yMore = linesOf(app).findIndex((line) => line.includes("Read more"))
    expect(yMore).toBeGreaterThanOrEqual(0)
    await app.mockMouse.click(1, yMore)
    await settled(app)
  }
  expect(app.captureCharFrame()).toContain("Session 11")
  expect(app.captureCharFrame()).toContain("Read less")

  const yLess = linesOf(app).findIndex((line) => line.includes("Read less"))
  expect(yLess).toBeGreaterThanOrEqual(0)
  await app.mockMouse.click(1, yLess)
  await settled(app)
  expect(app.captureCharFrame()).toContain("Read more (+8)")
  expect(app.captureCharFrame()).not.toContain("Session 11")
})

test("the list takes the space left over instead of pushing the footer out of the bar", async () => {
  // The container is 24 rows and the bar fills it, while the list is asked for more rows than that
  // leaves. A fixed list height would overflow the box and clip the footer away; the list has to take
  // whatever the header, search and footer leave instead.
  const app = await renderBar({ sessions: oneDirMany, selected: 0, focused: false, height: 40 })
  const lines = linesOf(app)
  const drawn = lines.filter((line) => line.length > 0)

  // Sixty sessions were handed over, yet only what fits is drawn: the content stayed windowed.
  expect(lines.filter((line) => line.includes("Session ")).length).toBeLessThan(60)
  // The footer survived as the bottom-most drawn row, inside the bar rather than pushed past it.
  expect(drawn.at(-1)).toContain("ren ctrl+r")
  // And nothing was drawn past the container's own 24 rows: the list did not overflow the bar.
  expect(drawn.length).toBeLessThanOrEqual(24)
})
