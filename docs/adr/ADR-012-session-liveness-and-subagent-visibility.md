# ADR-012: Session liveness everywhere, and subagents made reachable

## Status
**Proposed** — 2026-11-02

## Context

The web UI answers "what happened" well: the thread shows every turn, every tool line,
every thinking block, each with its spinner while it runs. It answers "what is happening
**now**, and **where**" poorly, and it cannot answer "what is the subagent doing".

That asymmetry is not an accident of effort. The detail is **streamed**, so it appears by
itself; the aggregate is **state**, and state has to be read, held and merged deliberately.

### Measured on 2026-11-02 (source, not impression)

| Fact | Where | Consequence |
|---|---|---|
| `working` is **one boolean** for the whole UI | `app.tsx:183` | At most one session can be shown as active |
| It is set **only for the active session** | `app.tsx:1815` — `if (properties.sessionID === active()) setWorking(…)` | A `session.status` event for any other session is dropped |
| `GET /session/status` returns **every** session's status | `handlers/session.ts:98` — `Object.fromEntries(yield* statusSvc.list())` | The data for the whole rail already arrives in one response |
| The UI throws all but one key away | `app.tsx:1004` — `activityFromStatus(data, active())` | Nine tenths of the payload is discarded |
| `SessionSummary` has **no state field** | `sessions.ts:26–38` | The rail has no data path to a state, even if it wanted one |
| Child sessions are **excluded** from `GET /session` | `session/session.ts:959, 999` — `isNull(SessionTable.parent_id)` | A subagent session never appears in the rail, by construction |
| `session.children(parentID)` exists, and so does its route | `session/session.ts:597`, `handlers/session.ts:109` | The subagent list is one call away and nothing calls it |
| `subtask` is in `HIDDEN_TYPES` | `view-model.ts:314` | A subagent launch has **no representation** in the thread |
| The thread's only session-level signal is a small text notice | `app.tsx:2144` — `{ text: "working…" }` in `.thread-head` | It sits at the top of the thread, far from where you are typing |

The gap is therefore not "we lack information". It is that the information is **read for one
session, thrown away for the rest, and never rendered where a decision is made**.

## Problem statement

One cause, four symptoms: **activity is a per-part detail, never a per-session aggregate**.

1. **The rail is blind.** Opening nine sessions to find the one still running is the only way
   to know. The rail is the screen you scan to choose — and it shows time and cost, not state.
2. **"Blocked" is not a state.** A session waiting for a permission or an answer is not merely
   idle: it is idle **because of you**. Today it looks exactly like a session you finished. The
   card appears only when you open that session, which is the moment you no longer needed it.
3. **The thread names nothing while it works.** When no part is streaming (a long `bash`, a
   subagent), the screen is a still frame with a small "working…" at the top. You cannot tell
   thinking from executing from waiting on a tool.
4. **Subagents are structurally invisible.** Three independent mechanisms hide them:
   parts are filtered (`HIDDEN_TYPES`), sessions are filtered (`isNull(parent_id)`), and the
   children route is unused. A workflow that dispatches four subagents looks like one slow task.

## Decision

### A. One activity vocabulary, four values

`idle · busy · retry · blocked`

`busy` and `retry` come from the server (`session.status` → `status.type`). `blocked` is
**derived** client-side: the session has a pending permission or question. It is derived rather
than asked for because the UI already holds both lists (`permissions()`, `questions()`), so it
costs nothing and cannot disagree with the card that is displayed.

The vocabulary is closed — a fifth state is a design decision, not a rendering detail.

### B. The rail carries the state, in the slot the time already owns

A session row is `name · time`. When a session is `busy`, **the time is the least useful field
on the line**: you already know when it started, and what you need is that it is still going.
So the trailing slot shows the state and the elapsed time (`⟳ 4m`), and returns to the
timestamp when the session goes `idle`. No layout shift, no extra width taken from the name,
no new column — the same 40-odd px, used for the more urgent fact.

`blocked` is the only state that earns a mark in the **leading** slot (the 16 px freed when
session icons were removed), because it is the only one that requires the user to act. That
asymmetry is the design: a state that needs you is allowed to take space.

### C. The thread names the current activity

Below the composer's stats line, a single line that says what is running **now** —
`thinking` · `read package.json` · `bash · 12s` · `waiting for you` — driven by the last
`running`/`pending` part of the active session, falling back to the session state when no part
is streaming. This is what makes a long silence legible instead of ambiguous.

Colour: never. State is carried by the icon and the word, per the existing monochrome rule.

### D. Subagents become a first-class subtree

Three changes, each small, together decisive:

1. **Render `subtask` parts** instead of hiding them: a line carrying `agent`, `description`,
   and its own state. It is the only place the prompt says "I am delegating" before anything
   comes back.
2. **Fetch children on demand** — `GET /session/{id}/children` when a parent row is expanded,
   cached until a `session.updated` for one of them. One call per expand, not per render.
3. **Open a child like a session**, in the same thread, with a breadcrumb back to its parent.
   A subagent's transcript is a transcript; it deserves the same reader.

Child sessions stay **out** of the workspace list — that exclusion is correct, and the fix is
not to remove it but to give them a parent to hang from.

## Options considered

| | 1 — Rail dot only | 2 — Full liveness, no subagents | **3 — Liveness + subagent subtree** |
|---|---|---|---|
| Rail shows running sessions | yes | yes | yes |
| `blocked` distinguished | no | yes | yes |
| Thread names current activity | no | yes | yes |
| Subagents visible / openable | no | no | yes |
| Server changes | none | optional | optional |
| Client surface touched | 1 row component | rail + thread + composer | + view-model, children fetch, breadcrumb |
| Risk of a wrong signal | medium (dot with no fallback) | low | low |
| Effort | ~3 h | ~1 day | ~1.5 days |

Option 1 is the tempting one and the one that ages worst: a dot with no vocabulary and no
fallback turns a missed event into a lie, and it fixes one third of the complaint.

## What it implies

### Data path — nothing new on the server

Everything needed already exists:

- `GET /session/status` → `Record<sessionID, { type: "idle" | "busy" | "retry" }>`, all sessions.
- `session.status` / `session.idle` events → per-session transitions, already subscribed.
- `GET /session/{id}/children` → child `Info[]`, including `parentID`.
- `subtask` parts → already in the transcript payload; merely filtered out.

**Optional** server change, and the only one worth arguing about: put `status` on the
`SessionSummary` returned by `GET /session`, so the rail needs one call instead of two. It is a
merge from a map already in memory (`statusSvc.list()`), not a schema change. Recommendation:
do it in phase 2, not phase 1 — the second call is cheap and the client already has a fallback
pattern for it.

### Client — one store, two sources

A single `activity: Map<sessionID, State>` seeded by REST on mount and on reconnect, then
maintained by events. The merge rule is the one already proven in `stream-sync.ts`: the event
wins while the stream is connected, REST wins after a reconnection, because a missed
`session.idle` is exactly the case that produced an earlier bug (`app.tsx:986`).

This replaces the `working` boolean rather than sitting beside it — two sources of the same
truth is the defect this ADR exists to remove.

### Cost and risk

- **~1.5 working days**, three commits, no new dependency, no new infrastructure.
- **Risk 1 — a wrong signal is worse than no signal.** A stale `busy` on a finished session
  teaches the user to ignore the indicator. Mitigation: the REST resync already exists and
  must be wired to the new store, plus a test for the missed-`idle` case.
- **Risk 2 — event volume.** A session emits ~75 `message.part.delta` per turn (measured
  2026-10-17). The new store must **not** subscribe to deltas: `session.status` fires on
  transitions only, which is a handful per turn.
- **Risk 3 — the rail row is already dense** (name, time, two hover actions). The proposal
  reuses the time slot rather than adding one; if the elapsed time does not fit, the fallback
  is the state alone.
- **Risk 4 — opening child sessions** may surface transcripts that were never meant to be read
  (system prompts of a subagent). This is a feature, not a leak, but the breadcrumb must make
  clear which session is displayed, so nobody answers a subagent thinking they are answering
  the parent.

### What does not change

The ADR-011 value contract (no spacing or radius outside the scale, no icon size outside 16/20,
no colour for state), the tool-line rendering, the permission card, the composer's behaviour,
and the exclusion of child sessions from the workspace list.

## Expected result

1. **The rail tells you which session to open** without opening any: a running session shows
   its state and elapsed time in the slot the timestamp occupies today.
2. **"Waiting for you" is unmistakable.** A session blocked on a permission or a question is
   visually distinct from a session that finished, and reverts the moment you reply.
3. **A silence is legible.** While the agent works and nothing streams, the thread says what it
   is doing (`thinking`, `tool · duration`), and says nothing when idle.
4. **A subagent is reachable.** The parent shows its subtask lines; expanding it lists its
   children with their own state; opening one shows its transcript with a way back.
5. **No regression in rigour.** `tokens.test.ts` and `icons.test.ts` stay green; the suite grows
   from 660 with named tests for the vocabulary, the merge rule, the missed-`idle` case and the
   children rendering.

## Acceptance criteria

1. Rail: with a busy session not open, the row shows `busy` + elapsed; on `session.idle` it
   returns to the timestamp — verified by API call and screen read.
2. Rail: a session with a pending permission reads as `blocked`, and stops reading so once
   answered — verified by creating a permission and replying.
3. Thread: during a long tool call, the current activity line names the tool; after idle, it
   disappears.
4. Subagents: a parent that dispatched a child lists it, and the child opens in the thread with
   a breadcrumb.
5. `tokens.test.ts`, `icons.test.ts`, `tsgo --noEmit` green; suite ≥ 660 with the four new test
   groups.

## Open questions

- Does the environment expose subagent activity through the **parent's** stream only, or can the
  UI subscribe per child session? If the latter, a child open in a tab must not duplicate its
  parent's parts.
- Should `blocked` cover a session waiting on a tool **timeout/retry** (`retry`), or stay a
  separate value? They read differently to a user: one waits on you, the other on a provider.
