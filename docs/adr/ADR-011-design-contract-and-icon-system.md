# ADR-011: A design contract and an icon system for the web UI

## Status
**Accepted** — 2026-11-02, implemented the same day in three commits
(`81174f8a1`, `3509146aa`, `3327a3661`). See "Measured results" at the end.

## Context

The web UI (`packages/webui`) grew by accretion. Its visual rules live as prose in
`styles.css` comments: each screen that was added picked the values it needed, and the
comment explained that choice locally. There is no closed set of values, so nothing can be
checked — only described. The same holds for icons: `icons.tsx` holds 18 shapes drawn by
hand, each with its own default size and one hardcoded stroke width.

The verdict that opened this ADR was "no rigour in the design definition, and mediocre
icons". That is measurable rather than a matter of taste, so it was measured.

### Measured on 2026-11-02 (before any change)

| What | Value | How |
|---|---|---|
| Spacing declarations (`padding`/`margin`/`gap`) | **447**, using **24** distinct px values: `-16,-6,-1,1,2,3,4,5,6,7,8,9,10,12,14,16,18,20,22,26,28,32,34,36` | regex over `styles.css` |
| `border-radius` declarations | **82**, using **13** distinct values: `2,3,4,5,6,7,8,9,10,12,14,16,50%,999px` + `var(--radius)` | regex over `styles.css` |
| Icon shapes | **18** hand-drawn, single hardcoded `stroke-width="1.6"` on a `24×24` viewBox | `icons.tsx` |
| Icon sizes in use | **6** distinct: `11,12,13,14,15,16` over 21 explicit `size={n}` props | grep over `*.tsx` |
| Effective rendered stroke | **0.80 px** at 12, 0.87 at 13, 0.93 at 14, **1.07 at 16** | `1.6 × size / 24` |
| Design documents in the repo | **none** — `docs/adr/` holds 007–010, all technical | directory listing |

Two of these numbers are the whole problem:

- **24 spacing values and 13 radii mean the spacing is chosen per screen, not systemically.** A
  value that exists once cannot be discussed, only obeyed or ignored.
- **Every icon renders with a stroke thinner than one pixel** (0.80–1.07 px), and the weight
  varies by **34 %** between the smallest and largest size. Below one physical pixel the
  browser antialiases a shape into grey mush; that is what "mediocre icons" looks like when
  it is not a question of taste. Lucide renders 1.33 px at 16 px, Tabler 1.33, Phosphor 1.5 —
  ours is the outlier, and it is the same for every icon.

## Problem statement

One cause, three symptoms: **no closed set of values**.

1. Alignment is local. Two screens that should agree do not, and no rule says which is right.
2. Radii drift the same way, so nested corners (a chip inside a card inside a panel) do not
   look concentric.
3. The icon stroke is under the pixel grid at every size the UI actually uses, so shapes
   read as soft and unequal to each other.

A style guide written in prose cannot fix this. Only a **closed set plus a gate** can: the
repository already holds the rule that "a rule without an artefact drifts — double it with a
check, a permission or a test". This ADR applies that rule to design.

## Decision

### A. A closed value contract

Values below are the **only** ones allowed. Anything else is a defect, not a variation.

| Family | Allowed | Notes |
|---|---|---|
| Space | `0, 2, 4, 8, 12, 16, 24, 32, 48` | 4 px base. `2` exists for optical insets inside a control (a 1 px hairline bearing). 8 steps, not 24 values. |
| Radius | `0, 4, 8, 12, 999` | `0` = panels (keeps the existing "bord à bord" rule), `4` = inline chips, `8` = controls, `12` = floating panels, `999` = pills. |
| Type | `--fs-title / base / note / meta / display` | Unchanged — this scale is already correct and measured. |
| Line-height | `--lh-tight / normal / prose` + bare `1` for glyphs | Unchanged. |
| Stroke | `--stroke-icon: 1.5` on a 24 grid | Rendered weight is what matters, see B. |
| Reveal | `0 / 0.5 / 1` | Hover-revealed actions. No intermediate values. |
| Lines | `--line-1`, `--line-2` (translucent white) | Unchanged. |

Negative space (`margin-left: -6px` and friends) is not a spacing value: it is an optical
correction and keeps its own explicit form, commented at the site.

### B. An icon system

**One primitive, two sizes, one geometry.**

- A single `Icon` component: `name`, `size` ∈ `{16, 20}`, `aria-hidden` by default. Per-icon
  wrapper functions with their own default sizes (`PlusIcon` at 13, `ChevronIcon` at 12,
  `GearIcon` at 14…) disappear: a default size per icon is how six sizes came to exist.
- Geometry, applied to every shape, borrowed or bespoke:
  - `viewBox="0 0 24 24"`, live area `20×20` with a 2 px keyline;
  - every coordinate on the **0.5 grid**;
  - `stroke-linecap="round"`, `stroke-linejoin="round"`, corner radius `2`;
  - at most 4 elements per shape (a limit the current set already aims for at 13 px).
- **Stroke is chosen so the rendered weight is constant ≈ 1.3 px**, which is what the
  reference sets achieve: `stroke-width` in user units = `1.3 × 24 / size`. At 16 → `2.0`
  (renders 1.33 px); at 20 → `1.55` (renders 1.29 px). Two sizes, two numbers, no arithmetic
  at the call site.
- Vocabulary, in three tiers:
  - **T1 — universal concepts**, shapes taken from Lucide (ISC): plus, gear, search, folder,
    chevron, copy, check, cross, clock, send, list, ellipsis. These are solved problems; drawing
    them again is where mediocrity entered.
  - **T2 — domain concepts**, bespoke, drawn to the spec above: workspace, guard, injection,
    harness, subagent, skill, plan, todo, tool families, MCP, plugin, provider.
  - **T3 — forbidden**: emoji and Unicode glyphs as icons (`🛡`, `◆`, `▸`), text glyphs
    standing in for shapes, and a second shape for a meaning already covered.
- **One shape, one meaning**, locked in a table: folder = workspace, chevron = disclosure
  state (it rotates, it is never replaced), plus = create, folder-plus = add a folder.

### C. Enforcement

A contract that nothing checks is prose again. Three artefacts:

1. `src/tokens.test.ts` — parses `styles.css` and fails when a `padding`/`margin`/`gap`/
   `border-radius`/`font-size` value falls outside the contract. Turns the table into a gate.
2. `src/icons.test.ts` — for every exported icon: `viewBox` is `24`, stroke comes from the
   token, every coordinate in every `d`/`x`/`cx`/`r` is on the 0.5 grid, and the shape has at
   most 4 elements.
3. A dev-only `/icons` route that renders the whole set at 16 and 20 on `--bg-1` and `--bg-2`,
   so the set is reviewed as a set, not icon by icon in context.

New value ⇒ amend this ADR. Not a local exception.

## Options considered

### Option 1 — Adopt Lucide wholesale

Replace `icons.tsx` with `lucide-solid` imports; add a CSS bridge for stroke and size.

- **+** Zero drawing cost, maintained upstream, ~1600 shapes, instantly consistent and above
  the sub-pixel threshold.
- **−** No shape for the domain vocabulary (`guard`, `injection`, `harness`, `subagent`), so
  those either fall back to a wrong metaphor or keep today's drawings — the inconsistency
  survives exactly where the product is specific.
- **−** Fixes the icons and leaves the spacing and radius drift untouched: half the problem.
- **−** Generic look, shared with a large part of the AI-tooling field.

### Option 2 — Lucide geometry + bespoke domain layer + the value contract **(recommended)**

T1 from Lucide, T2 drawn to the same geometry and stroke, everything driven by the contract,
gated by the two tests.

- **+** Universal concepts get shapes that have been refined by thousands of eyes; domain
  concepts get shapes that mean what they show.
- **+** One geometry means a borrowed shape and a bespoke one cannot be told apart — which is
  the actual definition of "a set".
- **+** The contract addresses the real defect (no closed values), not just the symptom.
- **+** The tests make it hold after this ADR is forgotten.
- **−** Two sources to keep aligned, mitigated by the shared spec and `icons.test.ts`.
- **−** ~12 bespoke icons to draw and review.
- **−** One new dependency (`lucide-solid`, ISC) and its upstream.

### Option 3 — Bespoke everything on a documented grid

- **+** Maximum identity, no dependency, no upstream drift.
- **−** ~40 icons to draw at a quality bar that has taken professional sets years.
- **−** Its failure mode is precisely today's state: hand-drawn, no spec, no gate. Building the
  spec is the work; redrawing the universal half adds cost without adding meaning.

| Criterion | 1 — Lucide | **2 — hybrid** | 3 — bespoke |
|---|---|---|---|
| Consistency of universal shapes | high | high | depends entirely on the drawing |
| Domain meaning | poor | high | high |
| Fixes spacing/radius drift | no | yes | yes |
| Drawing effort | none | ~12 icons | ~40 icons |
| Enforceable | partially | yes | yes |
| New dependency | yes | yes | no |
| Risk of regressing to today's state | low | low | high |

## Consequences

### Migration path, current → target

Three commits, each independently verifiable. Nothing is published between them.

1. **Contract** — add the tokens to `:root`; run a scripted audit that lists every off-scale
   declaration with its line; replace mechanically; add `tokens.test.ts`. Verify: test fails on
   the old file, passes on the new one, 648 tests still green, screenshots at 3 widths.
2. **Icons** — add the `Icon` primitive; bring T1 from `lucide-solid`; draw T2; add
   `icons.test.ts`; collapse the 21 `size={n}` call sites to `16`/`20`. Verify: the same, plus
   the `/icons` route reviewed as a set.
3. **Cleanup** — delete dead rules and the per-icon default sizes; keep the shape/meaning table
   beside the primitive.

### Cost

- Contract + audit + mechanical migration: ~2 h, plus ~1 h of visual verification.
- Icon primitive, T1 bridge, T2 drawing (12 shapes), test: ~5 h.
- Total ≈ 1 working day, in three commits. No new infrastructure.

### Risk

- **Visual regression across every screen** (rail, thread, composer, settings, plugins). This is
  the real cost. Mitigation: migrate per family, verify after each family, keep the last
  screenshots as the comparison baseline.
- **Bundle**: `lucide-solid` imports are per-icon and tree-shaken; the delta must be measured at
  implementation time, not assumed.
- **Licence**: Lucide is ISC — permissive, no attribution required in the UI, keep its notice in
  the dependency list.
- **Optical vs mechanical**: a 4 px base will look tight in places where the current 5 or 7 px
  were tuned by eye. Those places are found by review, not by the test; the test only guarantees
  they cannot come back anonymously.

### What does not change

Layout structure, component tree, behaviour, the text scale, the colour ramp, the
"bord à bord" rule, and every existing test's meaning.

## Acceptance criteria

1. `tokens.test.ts` green: **0** off-scale spacing/radius declarations, down from 24 spacing
   values and 13 radii.
2. **2** icon sizes in the whole UI (16, 20), down from 6.
3. Rendered stroke **1.30 ± 0.05 px** at both sizes, down from 0.80–1.07.
4. `icons.test.ts` green: every icon `viewBox 24`, on the 0.5 grid, ≤ 4 elements, stroke from
   the token.
5. `bun run typecheck` exit 0 and the 648 existing tests still green.
6. `/icons` reviewed: no shape is mistaken for another, and borrowed and bespoke shapes read as
   one family.

## Open questions

- Does the product keep the "no furniture" rule (no badges, no status pills) once spacing is
  systematic? It is compatible, but it removes the escape hatch that local tuning provided.
- Should the `/icons` route ship in production behind a flag, or stay a dev-only route? It is a
  maintenance surface either way; dev-only is cheaper and is the current recommendation.

## Measured results (2026-11-02, after implementation)

| Criterion | Before | After | How verified |
|---|---|---|---|
| Distinct spacing values | 24 | **8** (`2,4,8,12,16,24,32,48`) | regex over `styles.css` |
| Off-scale spacing declarations | 230 | **0** | `tokens.test.ts` |
| Distinct radius values | 13 | **4** (`4,8,12,999`) + `50%` for circles | `tokens.test.ts` |
| Off-scale radius declarations | 48 | **0** | `tokens.test.ts` |
| Icon sizes in use | 6 (`11…16`) | **1** (`16`); the API admits 2 | grep `size={n}` |
| Rendered stroke | 0.80 – 1.07 px | **1.30 px** at both sizes | `icons.test.ts` |
| Hand-drawn universal shapes | 12 | **0** — all from Lucide (ISC) | `icons.tsx` |
| Text glyphs as icons (`▸ ▾ ☰ ✓ ✕ …`) | 8 call sites | **0** | grep |
| Test suite | 648 | **660** green, 28 files | `vitest run` |
| Production bundle | — | 231.45 kB (67.33 kB gzip); gallery **absent** from the JS | `vite build` |
| `typecheck` | 0 | **0** | `tsgo --noEmit` |

Deviations from the plan, stated rather than glossed:

- **One size is used, not two.** `IconSize` admits `16` and `20`, and every call site passes `16`.
  No screen in the UI currently needs a larger glyph; leaving the second size unused is cheaper
  than inventing a use for it, and the type keeps the door to two — not six.
- **The `pending` todo state carries no mark.** A checkbox already says "not done"; the `·` that
  was there added a third shape for that information.
- **`--space-*` tokens exist but most declarations still use literal px.** The test gates the
  values, which is what prevents drift; migrating 447 declarations to `var()` is churn without a
  guard rail gained. It can be done incrementally.
- **`lucide-solid@1.65.0`** was added (ISC, per-icon imports, `sideEffects: false`). The bundle
  went from 224.7 kB to 231.45 kB — **+6.7 kB** raw, which is the measured cost of the borrow.

A finding worth recording: `readFileSync(new URL("./styles.css", import.meta.url))` throws
`The URL must be of scheme file` under jsdom, so `tokens.test.ts` resolves the file from
`process.cwd()` instead. The test would otherwise pass in isolation and fail in the suite.

