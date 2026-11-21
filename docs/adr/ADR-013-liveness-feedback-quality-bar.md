# ADR-013: Liveness feedback — what "done well" means, and what it costs

## Status
**Proposed** — 2026-11-02

## Why this ADR exists

Four defects were reported together: the composer gives no sign that the session is running and
its send button stays a send button; the running feedback sits at the very bottom of the chat,
which is the wrong place; thinking blocks animate forever; guard output is unreadable and
carries a spinner that never resolves.

They are not four bugs. They are one design failure seen from four angles: **motion is used as
decoration, and its stopping condition is derived from data that may never arrive.** Patching
each symptom would leave the cause.

So this ADR first fixes the standard, then measures the code against it.

## A. What "done well" means — seven rules, each falsifiable

A rule that cannot be checked is an intention. Each of these can be checked by looking at one
screen or one test.

1. **Motion is bound to a transition that is guaranteed to end.** An animation may run only
   while a state that *must* end is active. If the terminating signal can be absent — a missing
   `time.end`, a part the server never writes — then motion must *also* require the session to
   be `busy`. Motion that outlives its reason is a lie, and a lie teaches the user to ignore
   the indicator.
2. **One fact, one place.** A session's running state is shown where the user chooses a session
   (the rail), not repeated at the bottom of the transcript. Duplication makes two sources that
   can disagree; the previous design already produced that bug once.
3. **The composer is the control surface.** While a session runs, the primary action there is
   **stop**, in one gesture, from the place where the eye already is. A control that only sends
   is a control that cannot undo.
4. **No jargon on screen.** Anything a reader sees must be readable without knowing the
   harness's vocabulary. `tir(s) de garde-fou`, `loaded …`, `Injecting…` are internal phase
   names, not sentences.
5. **Silence is a state.** Nothing animates at rest. A frozen frame must never look like work,
   and work must never look frozen.
6. **Motion has a budget: one per session.** At most one animated element per session at a
   time — the one that names the current activity. Several simultaneous spinners cancel each
   other out: none is read.
7. **A stop is reachable from anywhere.** The gesture to interrupt exists wherever the state is
   visible, and never requires opening a menu.

## B. Measured against those rules

| Rule | What the code does | Evidence |
|---|---|---|
| 1 — motion ends with its reason | `reasoningLive` = `start` is a number ∧ `end` is **not** a number (`view-model.ts:77`). Nothing ties it to the session state. | A reasoning part from an aborted or interrupted turn keeps `end` undefined forever → the spinner never stops. |
| 1 — same | `injectionPhase` returns `"loading"` whenever the session is `busy` and the `instructions` part is absent (`injections.ts:105`). | If the server never writes that part, the line says `loaded …` for as long as the session stays busy — and the screenshot shows exactly that under the guard block. |
| 2 — one fact, one place | The rail says `working` (`SessionRow`), **and** a line under the composer repeats it (`.live-activity`). | Two places, two renderings, one fact. |
| 3 — composer is the control | `.send` is a `submit`, disabled when empty; no stop exists in the composer. `abortRun()` exists but is reachable only by double `Escape`. | Screenshot: arrow button while the session is clearly running. |
| 4 — no jargon | `3 tir(s) de garde-fou`, `loaded …`, `Injecting…` | Screenshot, items 4. |
| 5 — silence is a state | `.spinner::before` is `animation: tui-spin 0.8s step-end infinite` (`styles.css:5301`) — infinite by construction, and its presence is decided per part, not per session. | A frozen session shows moving marks. |
| 6 — motion budget | Screenshot shows **4** animated elements at once: two `thinking`, one `loaded …`, one `thinking` under the composer. | The reader reads none of them. |
| 7 — stop from anywhere | Double `Escape` only (`app.tsx:869`). | Undiscoverable: nothing on screen says so. |

The count in rule 6 is the clearest number in this ADR: **four spinners on one screen**, and the
session was doing one thing.

## C. The design

### C1. The composer carries the state and the control

While a session runs:

- the send button becomes a **stop** button (a filled square, same size, same place — the target
  does not move, so the gesture that sent is the gesture that stops);
- the field's placeholder becomes the current activity, in the agent's own words
  (`Executing mcp_terminal_ssh_run…`), not a generic phrase;
- a **1 px line runs along the top edge of the composer**, left to right, indeterminate. It is
  the "more visible animation in the chat" that was asked for: it is at the periphery of the
  text you are reading, it never competes with a word, and it stops dead when the session goes
  idle.

Why a line at the composer's edge and not something larger: the transcript is for reading. An
animation inside it competes with the text. The composer's border is the one place that is
always in view, never read, and already owned by the state.

### C2. The rail carries the state, and only the rail

- the word `working` disappears; the state becomes an **animated mark next to the session name**
  — a small ring that fills and empties, in the same 16 px slot the session icon used to occupy.
  A mark is read faster than a word, and it does not take width from the title;
- the trailing slot returns to showing **time** at all times — it was being borrowed for the
  state, which made the line's meaning depend on the session's state;
- `waiting for you` keeps its **word**, because it is the only state that requires the user to
  act, and a mark would not say what to do.

The bottom line under the composer is **removed**. It duplicated the rail and sat where the eye
rests after writing — the worst place for a permanent fixture.

### C3. Thinking stops when the session stops

`live` becomes `reasoningLive(part) && busy`. The rule is rule 1, applied literally: the part's
own bound is necessary but not sufficient; the session state is the guarantee. A finished or
aborted turn therefore shows a **duration** (or nothing), never a spinner.

### C4. Guard and injection output become sentences

- the perpetual spinner is removed from the injection line. Phases are shown as **completed
  steps with durations**, in the past tense, and the block is closed when the session is idle —
  because it is then history, not progress;
- `3 tir(s) de garde-fou` becomes a sentence that says what it is: *"3 guard rules fired in this
  turn"*, each line naming the rule and its condition in words a reader can act on;
- the diagnostic block is **folded by default** and never animated. It is a record, and a record
  does not move.

## D. What this implies

### Cost

- **~1 day**, four commits: composer (state + stop), rail mark, thinking gate, guard wording.
- No server change: `abortRun()`, `working()`, `reasoningLive()`, `injectionPhase()` all exist.
  What changes is **where** and **whether** they are rendered.

### Risk

- **The stop button is a real capability change.** `abortRun()` exists and is already wired to
  double `Escape`, but it is now one click from a place where a click is frequent. It must be
  confirmed by the state: a stop shown while idle, or absent while running, is worse than none.
  Mitigation: the button's rendering is driven by the same `working()` signal the rest uses, and
  a test asserts both directions.
- **Removing the bottom line removes the only textual statement of activity.** If the rail is
  collapsed, nothing says the session is running. Mitigation: the composer placeholder and the
  top-edge line are always visible, collapsed rail or not — that is precisely why C1 exists.
- **A mark instead of a word can be ambiguous.** "Filling ring" must not read as "unread" or
  "notification". Mitigation: it lives in the session slot, not the trailing slot, and it is the
  only animated thing in the rail.
- **Rule 6 (one animation per session) is a constraint on future work**, not just this change:
  any new indicator must replace, not add.
- **D-0009 (2026-11-21) — rule 6 is narrowed for tool lines.** It no longer applies to `running`
  tool lines: each one carries its own indicator, because a queue of parallel calls is several
  activities, and electing a single live line made the waiting ones read as finished. The rail and
  the composer keep exactly one animation each; the transcript no longer has to elect one live line
  among its tools.

### What does not change

The ADR-011 value contract (no spacing or radius off-scale, no icon outside 16/20, no colour for
state), the transcript's structure, the four-state vocabulary of ADR-012, and the server.

## E. Expected result

1. **While a session runs**, the composer shows a stop button where the send button was, a
   moving line along its top edge, and the current activity as placeholder text.
2. **When it stops**, all three disappear within one frame, and the button returns to send.
3. **The rail** shows a single animated mark beside the running session's name; no `working`
   word anywhere; `waiting for you` still written.
4. **No spinner survives its session**: after an aborted turn, no thinking block animates.
5. **At most one animation per session is visible** — countable in the DOM (`animation-name`
   running on at most one element per session).
6. **The guard block reads as a sentence** and is folded at rest; no `loaded …` or `tiring`
   jargon remains on screen.
7. `tsgo --noEmit` exit 0, suite ≥ 683 with named tests for: stop shown only while busy, thinking
   `live` false when the session is idle, injection line silent when idle, one animated mark per
   session.

## Open questions

- Does the top-edge line survive `prefers-reduced-motion`? It must: reduced motion should
  replace it with a **static** coloured edge, not remove the only signal that the session runs.
- Should the stop button require a confirmation on a long turn? No — interrupting is cheap and
  reversible (the transcript is kept); a confirmation on a stop is a way of keeping people
  stuck.
