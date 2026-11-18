import { Effect, Schema } from "effect"
import { Session } from "@/session/session"
import { BackgroundJob } from "@/background/job"
import * as Tool from "./tool"
import {
  mergeGoalFindings,
  namesFile,
  proofIsSubstantive,
  proofVerdict,
  shellWrittenFiles,
  touchedFiles,
  type GoalFinding,
  type TouchedPart,
} from "@/session/goal-evidence"
import { attributeDebt, looksLikePath, modifiedSince, observeWorkspace } from "@/session/workspace-debt"
import { failureReport, planChecks, testsFor } from "@/session/derived-checks"
import { classifyCommand } from "@/tool/shell-writes"
import {
  MINIMAL_DOD_ITEM,
  normalizeGoalList,
  parseGoalEditInput,
  serializeGoalStateCompressed,
} from "@/cli/cmd/tui/routes/session/goal-edit-parser"

type ContractSuggestion = {
  objective: string
  dod: string[]
  outOfScope: string[]
}

type ContractToolResponse = {
  status: "ok" | "error"
  action: "create" | "edit" | "suggest" | "apply" | "complete"
  updatedFields: string[]
  warnings: string[]
  suggestion?: ContractSuggestion
  goalState?: {
    status: string
    source: string
    goal: string
    dod: string[]
    outOfScope: string[]
    compressed?: string
    anchorUserID?: string
    version: number
    updatedAt: number
  }
}

type Metadata = {
  result: ContractToolResponse
}

const CreateParameters = Schema.Struct({
  objective: Schema.String.annotate({ description: "Objective / Objectif principal" }),
  dod: Schema.optional(Schema.mutable(Schema.Array(Schema.String))).annotate({
    description: "Definition of Done items",
  }),
  outOfScope: Schema.optional(Schema.mutable(Schema.Array(Schema.String))).annotate({
    description: "Out-of-scope / Hors périmètre items",
  }),
})

const EditParameters = Schema.Struct({
  objective: Schema.optional(Schema.String).annotate({ description: "New objective text" }),
  dod: Schema.optional(Schema.mutable(Schema.Array(Schema.String))).annotate({
    description: "Replace DoD list when provided",
  }),
  outOfScope: Schema.optional(Schema.mutable(Schema.Array(Schema.String))).annotate({
    description: "Replace out-of-scope list when provided",
  }),
})

const PromptParameters = Schema.Struct({
  prompt: Schema.String.annotate({
    description: "Free user text (FR/EN). Supports labels like Objective/Objectif, DoD/Définition de Done, Out of Scope/Hors périmètre",
  }),
})

const SuggestParameters = Schema.Struct({
  prompt: Schema.optional(Schema.String).annotate({
    description: "Optional prompt text; if omitted, suggestion uses recent conversation context.",
  }),
})

const OOS_KEYWORDS = [
  "out of scope",
  "hors périmètre",
  "hors perimetre",
  "scope exclusion",
  "ne pas",
  "excluded",
  "exclu",
]

function isOutOfScopeItem(item: string): boolean {
  const lower = item.toLowerCase()
  return OOS_KEYWORDS.some((keyword) => lower.includes(keyword))
}

function collectBulletItems(text: string): { dod: string[]; outOfScope: string[] } {
  const dod: string[] = []
  const outOfScope: string[] = []
  const lines = text.split(/\r?\n/)
  for (const line of lines) {
    const match = line.match(/^\s*(?:[-*•]|\d+[.)])\s+(.+?)\s*$/)
    const item = match?.[1]?.trim()
    if (!item) continue
    if (isOutOfScopeItem(item)) outOfScope.push(item)
    else dod.push(item)
  }
  return { dod: normalizeGoalList(dod), outOfScope: normalizeGoalList(outOfScope) }
}

function firstSentenceObjective(text: string): string {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)

  for (const line of lines) {
    if (/^(objective|objectif|goal|dod|definition of done|d[ée]finition de done|out of scope|hors périmètre|oos)\s*:/i.test(line)) {
      continue
    }
    if (/^(?:[-*•]|\d+[.)])\s+/.test(line)) continue
    if (line.length < 3) continue
    return (line.split(/[.!?]\s/)[0] ?? line).trim().slice(0, 220)
  }

  return ""
}

function extractPromptTextFromMessages(messages: Tool.Context["messages"]): string {
  const chunks: string[] = []
  for (let i = messages.length - 1; i >= 0; i--) {
    const msg = messages[i]
    if (!msg || msg.info.role !== "user") continue
    for (const part of msg.parts) {
      if (part.type !== "text") continue
      if (!part.text?.trim()) continue
      chunks.push(part.text.trim())
      if (chunks.length >= 3) break
    }
    if (chunks.length >= 3) break
  }
  return chunks.reverse().join("\n\n")
}

function draftFromPrompt(text: string): { draft?: ContractSuggestion; warnings: string[] } {
  const warnings: string[] = []
  const parsed = parseGoalEditInput(text)
  const bullets = collectBulletItems(text)

  const objective = parsed.goal || firstSentenceObjective(text)
  let dod = normalizeGoalList(parsed.dod)
  let outOfScope = normalizeGoalList(parsed.outOfScope)

  // Fallback for free-form prompts without explicit sections.
  if (dod.length === 0 && outOfScope.length === 0) {
    dod = bullets.dod
    outOfScope = bullets.outOfScope
  }

  if (!objective) {
    warnings.push("Unable to infer objective from prompt.")
    return { warnings }
  }

  if (dod.length === 0) {
    dod = [MINIMAL_DOD_ITEM]
    warnings.push("No DoD detected; applied minimal DoD fallback.")
  }

  const hasSectionHeaders =
    /(objective|objectif|goal|dod|definition of done|d[ée]finition de done|out\s*of\s*scope|hors\s*p[ée]rim[èe]tre|oos)\s*:/i.test(
      text,
    )
  if (hasSectionHeaders && parsed.goal.length === 0) {
    warnings.push("Section headers detected but objective was empty; used free-text fallback.")
  }

  return {
    draft: {
      objective,
      dod,
      outOfScope,
    },
    warnings,
  }
}

function responseResult(result: ContractToolResponse) {
  return {
    title: `Contract ${result.action}`,
    output: JSON.stringify(result, null, 2),
    metadata: { result },
  }
}

// Stored in Session.goalState and persisted by session projector/storage.
function sameStringList(left: unknown, right: string[]) {
  const normalized = normalizeGoalList(Array.isArray(left) ? left.filter((item): item is string => typeof item === "string") : [])
  return normalized.length === right.length && normalized.every((item, index) => item === right[index])
}

function sameGoalContract(previous: any, objective: string, dod: string[], outOfScope: string[]) {
  if (!previous) return false
  return previous.goal?.trim() === objective.trim() && sameStringList(previous.dod, dod) && sameStringList(previous.outOfScope, outOfScope)
}

function nextGoalState(input: {
  previous: any
  objective: string
  dod: string[]
  outOfScope: string[]
  source: "auto" | "user"
  status: "draft" | "edited"
}) {
  const goal = input.objective.trim()
  const dod = normalizeGoalList(input.dod)
  const outOfScope = normalizeGoalList(input.outOfScope)
  const { completion: _completion, ...previous } = input.previous ?? {}
  return {
    ...previous,
    status: input.status,
    source: input.source,
    goal,
    dod,
    outOfScope,
    compressed: serializeGoalStateCompressed(goal, dod, outOfScope),
    version: ((input.previous?.version as number | undefined) ?? 0) + 1,
    updatedAt: Date.now(),
  }
}

function createToolDefinition(actionId: "create" | "edit") {
  return Effect.gen(function* () {
    const sessions = yield* Session.Service
    return {
      description:
        actionId === "create"
          ? "Create task contract objective + DoD + out-of-scope in the current session goalState."
          : "Edit existing task contract fields in the current session goalState.",
      parameters: actionId === "create" ? CreateParameters : EditParameters,
      execute: (params: any, ctx: Tool.Context<Metadata>) =>
        Effect.gen(function* () {
          const session = yield* sessions.get(ctx.sessionID).pipe(Effect.orDie)
          const previous = session.goalState ?? null

          if (actionId === "edit" && !previous) {
            return responseResult({
              status: "error",
              action: "edit",
              updatedFields: [],
              warnings: ["No existing contract found to edit in current session."],
            })
          }

          const objective = typeof params.objective === "string" ? params.objective.trim() : ""
          const dodInput = params.dod !== undefined ? normalizeGoalList(params.dod) : undefined
          const oosInput = params.outOfScope !== undefined ? normalizeGoalList(params.outOfScope) : undefined

          if (actionId === "create" && !objective) {
            return responseResult({
              status: "error",
              action: "create",
              updatedFields: [],
              warnings: ["Objective cannot be empty."],
            })
          }

          if (actionId === "edit" && !objective && dodInput === undefined && oosInput === undefined) {
            return responseResult({
              status: "error",
              action: "edit",
              updatedFields: [],
              warnings: ["Nothing to edit: provide at least one field (objective, dod, outOfScope)."],
            })
          }

          const baseObjective = objective || (previous?.goal ?? "")
          if (!baseObjective.trim()) {
            return responseResult({
              status: "error",
              action: actionId,
              updatedFields: [],
              warnings: ["Objective cannot be empty."],
            })
          }

          const baseDod =
            dodInput ?? (normalizeGoalList(previous?.dod).length > 0 ? normalizeGoalList(previous?.dod) : [MINIMAL_DOD_ITEM])
          const baseOos = oosInput ?? normalizeGoalList(previous?.outOfScope)

          if (sameGoalContract(previous, baseObjective, baseDod, baseOos)) {
            return responseResult({
              status: "ok",
              action: actionId,
              updatedFields: [],
              warnings: ["No semantic change; goalState was not rewritten."],
              goalState: previous ?? undefined,
            })
          }

          const next = nextGoalState({
            previous,
            objective: baseObjective,
            dod: baseDod,
            outOfScope: baseOos,
            source: "user",
            status: previous ? "edited" : "draft",
          })

          yield* sessions.setGoalState({ sessionID: ctx.sessionID, goalState: next })

          const updatedFields = [
            ...(objective ? ["objective"] : []),
            ...(dodInput !== undefined ? ["dod"] : []),
            ...(oosInput !== undefined ? ["outOfScope"] : []),
          ]

          return responseResult({
            status: "ok",
            action: actionId,
            updatedFields: updatedFields.length > 0 ? updatedFields : ["objective", "dod", "outOfScope"],
            warnings: [],
            goalState: next,
          })
        }),
    } satisfies Tool.DefWithoutID<any, Metadata>
  })
}

export const CreateObjectifTool = Tool.define("create_objectif", createToolDefinition("create"))
export const CreateObjectiveTool = Tool.define("create_objective", createToolDefinition("create"))
export const EditObjectifTool = Tool.define("edit_objectif", createToolDefinition("edit"))
export const EditObjectiveTool = Tool.define("edit_objective", createToolDefinition("edit"))

export const SuggestObjectifTool = Tool.define(
  "suggest_objectif",
  Effect.gen(function* () {
    return {
      description:
        "Suggest objective + DoD + out-of-scope from provided prompt or recent user context without persisting changes.",
      parameters: SuggestParameters,
      execute: (params: Schema.Schema.Type<typeof SuggestParameters>, ctx: Tool.Context<Metadata>) =>
        Effect.gen(function* () {
          const sourceText = (params.prompt ?? "").trim() || extractPromptTextFromMessages(ctx.messages)
          if (!sourceText) {
            return responseResult({
              status: "error",
              action: "suggest",
              updatedFields: [],
              warnings: ["No prompt/context text available to generate a suggestion."],
            })
          }

          const { draft, warnings } = draftFromPrompt(sourceText)
          if (!draft) {
            return responseResult({
              status: "error",
              action: "suggest",
              updatedFields: [],
              warnings,
            })
          }

          return responseResult({
            status: "ok",
            action: "suggest",
            updatedFields: [],
            warnings,
            suggestion: draft,
          })
        }),
    } satisfies Tool.DefWithoutID<typeof SuggestParameters, Metadata>
  }),
)

export const ApplyContractFromPromptTool = Tool.define(
  "apply_contract_from_prompt",
  Effect.gen(function* () {
    const sessions = yield* Session.Service

    return {
      description:
        "Parse a free user prompt (FR/EN labels supported) and apply objective + DoD + out-of-scope to current session goalState.",
      parameters: PromptParameters,
      execute: (params: Schema.Schema.Type<typeof PromptParameters>, ctx: Tool.Context<Metadata>) =>
        Effect.gen(function* () {
          const prompt = params.prompt.trim()
          if (!prompt) {
            return responseResult({
              status: "error",
              action: "apply",
              updatedFields: [],
              warnings: ["Prompt cannot be empty."],
            })
          }

          const session = yield* sessions.get(ctx.sessionID).pipe(Effect.orDie)
          const previous = session.goalState ?? null
          const { draft, warnings } = draftFromPrompt(prompt)

          if (!draft || !draft.objective.trim()) {
            return responseResult({
              status: "error",
              action: "apply",
              updatedFields: [],
              warnings: warnings.length > 0 ? warnings : ["Unable to parse objective from prompt."],
            })
          }

          if (sameGoalContract(previous, draft.objective, draft.dod, draft.outOfScope)) {
            return responseResult({
              status: "ok",
              action: "apply",
              updatedFields: [],
              warnings: [...warnings, "No semantic change; goalState was not rewritten."],
              goalState: previous ?? undefined,
            })
          }

          const next = nextGoalState({
            previous,
            objective: draft.objective,
            dod: draft.dod,
            outOfScope: draft.outOfScope,
            source: "auto",
            status: previous ? "edited" : "draft",
          })

          yield* sessions.setGoalState({ sessionID: ctx.sessionID, goalState: next })

          return responseResult({
            status: "ok",
            action: "apply",
            updatedFields: ["objective", "dod", "outOfScope"],
            warnings,
            goalState: next,
          })
        }),
    } satisfies Tool.DefWithoutID<typeof PromptParameters, Metadata>
  }),
)

const CompleteParameters = Schema.Struct({
  summary: Schema.optional(Schema.String).annotate({
    description: "Short summary of what was accomplished for the current objective (shown to the user for confirmation).",
  }),
  evidence: Schema.optional(
    Schema.Array(
      Schema.Struct({
        dod: Schema.String.annotate({ description: "The DoD item this proves. Quote it or paraphrase it closely." }),
        proof: Schema.String.annotate({
          description:
            "A reproducible artifact: the command that was run and its exit code, a test result, a measured number, a file path and what it contains, an observed output. Not an opinion.",
        }),
      }),
    ),
  ).annotate({
    description: "One entry per DoD item, each carrying a verifiable artifact. Required — completion is refused without it.",
  }),
  findings: Schema.optional(Schema.Array(Schema.Struct({
    id: Schema.String,
    severity: Schema.Literals(["info", "low", "medium", "high", "critical"]),
    status: Schema.Literals(["open", "closed", "residual", "out_of_scope"]),
    summary: Schema.String,
    scope: Schema.optional(Schema.String),
    evidence: Schema.optional(Schema.Array(Schema.String)),
  }))).annotate({ description: "Stable findings. OPEN blocks completion; closure requires independent evidence." }),
  outcome: Schema.optional(
    Schema.Literals(["completed", "blocked"]).annotate({
      description:
        'Use "blocked" only when a required DoD item cannot be proven because of an external obstacle you cannot remove (missing credential or permission, unavailable service, third party). A locally fixable gap is not a blocker: keep working. Defaults to "completed".',
    }),
  ),
  unverified: Schema.optional(
    Schema.Array(
      Schema.Struct({
        dod: Schema.String,
        reason: Schema.String.annotate({ description: "Why this item could not be proven, stated plainly." }),
      }),
    ),
  ).annotate({
    description:
      'Required DoD items you cannot prove. On a normal completion they keep the objective open; with outcome "blocked" they must each name the external obstacle, and the objective is recorded as blocked for the user.',
  }),
})

export function matchesDodItem(claim: string, item: string): boolean {
  const normalize = (value: string) =>
    value
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, " ")
      .split(/\s+/)
      .filter((word) => word.length > 3)
  // Comparaison sur le texte normalisé, avant tout comptage de mots : un livrable cité **mot pour
  // mot** doit correspondre même quand la formulation est longue et que le ratio de mots partagés
  // tombe sous le seuil (mesuré le 2026-11-18 : un livrable recopié à l'identique était déclaré non
  // prouvé, et le mode `blocked` réclamait alors un blocage externe pour un livrable livré).
  const flatten = (value: string) =>
    value
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim()
  const claimed = flatten(claim)
  const wanted = flatten(item)
  if (!claimed || !wanted) return false
  if (claimed === wanted) return true
  if (claimed.includes(wanted) || wanted.includes(claimed)) return true
  // Même début sur une longueur significative : la paraphrase reprend la tête du livrable.
  let shared = 0
  while (shared < claimed.length && shared < wanted.length && claimed[shared] === wanted[shared]) shared++
  if (shared >= 24) return true

  const claimWords = new Set(normalize(claim))
  if (claimWords.size === 0) return false
  const itemWords = normalize(item)
  if (itemWords.length === 0) return false
  const overlap = itemWords.filter((word) => claimWords.has(word)).length
  return overlap / itemWords.length >= 0.34
}


const DELIVERY_ONLY_DOD = /^(?:rapport final concis|rapport de livraison|réponse finale(?: structurée)?|résumé final(?: de la réponse)?|concise final report|final response|delivery report|at delivery|report checks actually run)\b/i

export function isDeliveryOnlyDod(item: string) {
  return DELIVERY_ONLY_DOD.test(item.trim())
}

export function evidenceGatedDodItems(items: readonly string[]) {
  return items.map((item) => item.trim()).filter((item) => item && item !== MINIMAL_DOD_ITEM && !isDeliveryOnlyDod(item))
}

/** For an implementation objective, a high-severity finding left `residual` is a
 *  renamed unresolved defect, not completion: the model must close it with
 *  evidence, mark it `out_of_scope` as an explicit scope decision, or record the
 *  objective as `blocked` for an obstacle outside its control. Audits, plans and
 *  plain answers are unaffected — documenting a defect can be their result. */
export function blockingResidualFindings(
  deliverable: string | undefined,
  findings: readonly GoalFinding[],
): GoalFinding[] {
  if (deliverable !== "implementation") return []
  return findings.filter(
    (finding) => finding.status === "residual" && (finding.severity === "high" || finding.severity === "critical"),
  )
}

/** Background jobs started by one session. A running one is unresolved work, so
 *  the objective cannot be declared done until it finishes or is cancelled. */
export function sessionRunningJobs(
  jobs: readonly {
    id: string
    type: string
    status: string
    started_at: number
    metadata?: Record<string, unknown>
  }[],
  sessionID: string,
) {
  return jobs.filter((job) => job.status === "running" && job.metadata?.parentSessionId === sessionID)
}

function lastUserMessageID(messages: Tool.Context["messages"]): string | undefined {
  for (let i = messages.length - 1; i >= 0; i--) {
    const msg = messages[i]
    if (msg?.info.role === "user") return msg.info.id
  }
  return undefined
}

/** Variant of responseResult that overrides the human-readable `output` (F6). */
function responseWithOutput(result: ContractToolResponse, output: string) {
  return {
    title: `Contract ${result.action}`,
    output,
    metadata: { result },
  }
}

function completeToolDefinition() {
  return Effect.gen(function* () {
    const sessions = yield* Session.Service

    return {
      description:
        'Mark the current task objective as achieved, or record an external blocker with outcome "blocked". Requires evidence: one verifiable artifact per DoD item (command + exit code, test output, measured value, file path, observed behaviour). Completion is refused when a required DoD item has no proof: an unverified item no longer counts as done. A gap you can still fix is more work, not completion; use outcome "blocked" only for an obstacle outside your control and declare it in `unverified` with a reason.',
      parameters: CompleteParameters,
      execute: (params: Schema.Schema.Type<typeof CompleteParameters>, ctx: Tool.Context<Metadata>) =>
        Effect.gen(function* () {
          const session = yield* sessions.get(ctx.sessionID).pipe(Effect.orDie)
          const previous = session.goalState ?? null

          if (!previous || !previous.goal?.trim()) {
            return responseResult({
              status: "error",
              action: "complete",
              updatedFields: [],
              warnings: ["No active objective to complete."],
            })
          }
          if (previous.status === "skipped") {
            return responseResult({
              status: "error",
              action: "complete",
              updatedFields: [],
              warnings: ["Objective tracking is skipped for this session; nothing to complete."],
            })
          }

          // The DoD is the contract. Without a gate here, "completed" only means
          // the model decided to say so — which is precisely what it is worst at.
          const dodItems = evidenceGatedDodItems(previous.dod ?? [])
          const evidence = (params.evidence ?? []).filter((item) => item.dod?.trim() && item.proof?.trim())
          const unverified = (params.unverified ?? []).filter((item) => item.dod?.trim() && item.reason?.trim())
          const outcome = params.outcome ?? "completed"
          const now = Date.now()
          const incomingFindings: GoalFinding[] = (params.findings ?? []).map((item) => ({
            id: item.id, severity: item.severity, status: item.status, summary: item.summary, scope: item.scope,
            evidence: [...(item.evidence ?? [])], firstSeenAt: now, updatedAt: now,
          }))
          const findings = mergeGoalFindings(previous.findings ?? [], incomingFindings, now)
          const findingsChanged = JSON.stringify(findings) !== JSON.stringify(previous.findings ?? [])
          const openFindings = findings.filter((finding) => finding.status === "open")
          if (openFindings.length > 0) {
            const pending = findingsChanged
              ? {
                  ...previous,
                  status: previous.status === "completed" ? "edited" as const : previous.status,
                  findings,
                  version: (previous.version ?? 0) + 1,
                  updatedAt: now,
                }
              : previous
            if (findingsChanged) yield* sessions.setGoalState({ sessionID: ctx.sessionID, goalState: pending })
            return responseResult({
              status: "error", action: "complete", updatedFields: findingsChanged ? ["findings"] : [],
              warnings: [
                "Completion refused: sticky findings remain OPEN.",
                ...openFindings.map((finding) => `${finding.id}: ${finding.summary}`),
                "Close each finding with independent evidence, or explicitly mark it RESIDUAL/OUT-OF-SCOPE with evidence.",
              ], goalState: pending,
            })
          }

          // Async work started by this session must finish before the objective is
          // declared done: a running background subagent is unresolved work, not a
          // completed mission. `blocked` stays available for a stalled task.
          const backgroundService = yield* Effect.serviceOption(BackgroundJob.Service)
          const runningJobs = backgroundService._tag === "Some" ? yield* backgroundService.value.list() : []
          const blockingJobs = sessionRunningJobs(runningJobs, ctx.sessionID)
          if (outcome !== "blocked" && blockingJobs.length > 0) {
            return responseResult({
              status: "error",
              action: "complete",
              updatedFields: [],
              warnings: [
                "Completion refused: background work started by this session is still running.",
                ...blockingJobs.map(
                  (job) => `${job.id} (${job.type}) running since ${new Date(job.started_at).toISOString()}`,
                ),
                "Wait for it with the task tool (action=wait), collect its result, or cancel it before completing.",
              ],
              goalState: previous,
            })
          }

          // An implementation objective is not done while a high-severity defect
          // it surfaced is merely relabelled `residual`. Audits may legitimately
          // end with documented defects, so the rule is scoped to implementation.
          const blockingResidual = blockingResidualFindings(previous.deliverable, findings)
          if (blockingResidual.length > 0) {
            const pending = {
              ...previous,
              status: "edited" as const,
              findings,
              version: (previous.version ?? 0) + 1,
              updatedAt: now,
            }
            yield* sessions.setGoalState({ sessionID: ctx.sessionID, goalState: pending })
            return responseResult({
              status: "error",
              action: "complete",
              updatedFields: ["findings"],
              warnings: [
                "Completion refused: an implementation objective cannot close with high-severity findings left residual.",
                ...blockingResidual.map((finding) => `${finding.id}: ${finding.summary}`),
                'Close them with evidence, mark them out_of_scope as an explicit scope decision, or use outcome "blocked" for an obstacle outside your control.',
              ],
              goalState: pending,
            })
          }

          if (previous.status === "completed") {
            const completed = findingsChanged
              ? { ...previous, findings, version: (previous.version ?? 0) + 1, updatedAt: now }
              : previous
            if (findingsChanged) yield* sessions.setGoalState({ sessionID: ctx.sessionID, goalState: completed })
            return responseResult({
              status: "ok", action: "complete", updatedFields: findingsChanged ? ["findings"] : [],
              warnings: [findingsChanged ? "Objective already completed; sticky findings updated." : "Objective already completed."],
              goalState: completed,
            })
          }

          // Derived debt: every file this transcript claims to have written must be
          // named by a valid proof. Recomputed here, from the parts themselves, on
          // each attempt — so it cannot be forgotten, restated away or rot, and it
          // costs no prompt budget. An objective that wrote nothing owes nothing.
          const transcript = yield* sessions.messages({ sessionID: ctx.sessionID }).pipe(Effect.orDie)
          const parts = transcript.flatMap((message) => message.parts) as unknown as TouchedPart[]
          // Two sources, and the observation wins when they disagree: the tool
          // calls say what the session meant to write, `git status` says what the
          // working tree actually holds. A script that writes without naming a
          // target is invisible to the first and obvious to the second.
          // The transcript's own claim, kept whole: `attributeDebt` needs the raw entries to decide
          // which observed files the session said it wrote, while only path-shaped values may become
          // a file the closure must name — `316` or `key=valid` were charged as paths no proof could
          // ever name, which is a refusal with no way out.
          const claimed = [
            ...touchedFiles(parts),
            ...shellWrittenFiles(parts, (command) => {
              const verdict = classifyCommand(command)
              return verdict.kind === "writes" ? verdict.targets : []
            }),
          ]
          const declared = claimed.filter(looksLikePath)
          // The server runs one instance per project directory, so its cwd is the
          // workspace whose tree the observation reads.
          const root = process.cwd()
          const since = Number((session as { time?: { created?: number } }).time?.created ?? 0)
          // `git status` never says who wrote a file. The harness's own supervisors (and any other
          // process in the tree) write untracked state files there, so charging them blocked a
          // closure on files this session had never touched. A tracked edit stays debt whoever
          // wrote it — that is the opaque-script case the observation exists for — and an untracked
          // file is charged only where this session said it wrote.
          const { charged, unattributed } = attributeDebt(
            claimed,
            modifiedSince(
              observeWorkspace(root, (command) =>
                new TextDecoder().decode(Bun.spawnSync(command, { cwd: root }).stdout),
              ),
              since,
            ).filter((entry) => looksLikePath(entry.filepath)),
          )
          const candidates = [...new Set([...declared, ...charged.map((entry) => entry.filepath)])]
          const proven = evidence.filter((entry) => proofVerdict(entry.proof).ok)
          const unaccounted = candidates.filter((file) => !proven.some((entry) => namesFile(entry.proof, file)))

          // The floor nobody had to state: the tests that already mention these
          // files are their specification. One command for the whole change, capped,
          // so a wide diff cannot turn a closure attempt into a full suite run.
          if (process.env.OPENCODE_DERIVED_CHECKS !== "0" && candidates.length > 0 && candidates.length <= 8) {
            const checks = testsFor(candidates, (needle) => {
              const found = Bun.spawnSync(
                ["rg", "-l", "--glob", "*.test.ts", "--glob", "*.test.tsx", needle, "test", "src"],
                { cwd: root },
              )
              return new TextDecoder()
                .decode(found.stdout)
                .split("\n")
                .map((line) => line.trim())
                .filter(Boolean)
            })
            const plan = planChecks(checks)
            if (plan.files.length > 0) {
              const run = Bun.spawnSync(["bun", "test", "--timeout", "30000", ...plan.files], { cwd: root })
              const code = run.exitCode ?? 1
              if (code !== 0) {
                const output = new TextDecoder().decode(run.stdout) + new TextDecoder().decode(run.stderr)
                return responseResult({
                  status: "error",
                  action: "complete",
                  updatedFields: [],
                  warnings: failureReport(checks, code, output),
                  goalState: previous ?? undefined,
                })
              }
            }
          }
          if (outcome !== "blocked" && unaccounted.length > 0) {
            return responseResult({
              status: "error",
              action: "complete",
              updatedFields: [],
              warnings: [
                "Completion refused: a file this turn wrote is named by no proof.",
                ...unaccounted.map((file) => `No proof names: ${file}`),
                // Reported, never charged: the session is told what else moved in the tree, so a
                // silent exclusion cannot hide a write the session did make outside its declarations.
                ...(unattributed.length > 0
                  ? [
                      `Changed in the tree but not charged to this session (no tool call named them): ${unattributed
                        .map((entry) => entry.filepath)
                        .join(", ")}`,
                    ]
                  : []),
                "Name each file you changed in a proof (its path or path:line plus what you observed), or mark the item unverified with the reason it cannot be checked.",
              ],
              goalState: previous ?? undefined,
            })
          }

          if (dodItems.length > 0) {
            const weak = evidence.filter((item) => !proofIsSubstantive(item.proof))
            // The refusal states which anchor is missing, per item: "add evidence"
            // taught the model to restate its claim in the language of evidence.
            const weakReasons = evidence.flatMap((item) => {
              const verdict = proofVerdict(item.proof)
              return verdict.ok ? [] : [`Unproven DoD item "${item.dod}": "${item.proof}" → ${verdict.reason}`]
            })
            const provenByEvidence = (item: string) =>
              evidence.some((entry) => proofIsSubstantive(entry.proof) && matchesDodItem(entry.dod, item))
            const declaredGap = (item: string) => unverified.some((entry) => matchesDodItem(entry.dod, item))
            const unproven = dodItems.filter((item) => !provenByEvidence(item))

            if (outcome === "blocked") {
              // A blocker is a claim too: each unproven item must name the external
              // obstacle, otherwise "blocked" becomes the new silent success.
              const undeclared = unproven.filter((item) => !declaredGap(item))
              const shallow = unverified.filter((entry) => entry.reason.trim().length < 12)
              // Dire **pourquoi** un livrable reste non prouvé, au lieu de réclamer un blocage : quand
              // une preuve a bien été fournie mais que son ancre a été rejetée, "no blocker declared"
              // est un message trompeur — le modèle croit avoir prouvé, et boucle (mesuré le
              // 2026-11-18 : cinq tentatives, preuve valide à ses yeux, refus identique).
              const undeclaredDetail = undeclared.map((item) => {
                const supplied = evidence.filter((entry) => matchesDodItem(entry.dod, item))
                if (supplied.length === 0) return `No evidence and no blocker for DoD item: ${item}`
                const rejected = supplied.flatMap((entry) => {
                  const verdict = proofVerdict(entry.proof)
                  return verdict.ok ? [] : [verdict.reason]
                })
                return rejected.length > 0
                  ? `Proof rejected for DoD item: ${item} → ${rejected[0]}`
                  : `No blocker declared for DoD item: ${item}`
              })
              if (undeclared.length > 0 || shallow.length > 0) {
                return responseResult({
                  status: "error",
                  action: "complete",
                  updatedFields: [],
                  warnings: [
                    "Blocked outcome refused: every unproven DoD item needs a declared external blocker.",
                    ...undeclaredDetail,
                    ...shallow.map((entry) => `Blocker reason too vague for: ${entry.dod}`),
                    "Pass `unverified: [{ dod, reason }]` naming the obstacle and why it is outside your control, or keep working.",
                  ],
                  goalState: previous ?? undefined,
                })
              }
            } else if (unproven.length > 0 || weak.length > 0) {
              return responseResult({
                status: "error",
                action: "complete",
                updatedFields: [],
                warnings: [
                  "Completion refused: the DoD is not backed by verifiable evidence.",
                  ...unproven.map((item) => `No proof for DoD item: ${item}`),
                  ...weakReasons,
                  "Provide `evidence: [{ dod, proof }]` where each proof is re-observable (command + exit code, test output, measured value, file path and content).",
                  'A required item you cannot prove is more work, not completion. Only for a genuine external obstacle, call again with `outcome: "blocked"` and a reasoned `unverified` entry.',
                ],
                goalState: previous ?? undefined,
              })
            }
          }

          const next = {
            ...previous,
            status: outcome === "blocked" ? ("blocked" as const) : ("completed" as const),
            anchorUserID: lastUserMessageID(ctx.messages),
            findings,
            completion: {
              summary: params.summary?.trim() || undefined,
              evidence: evidence.map((item) => ({ ...item })),
              unverified: unverified.map((item) => ({ ...item })),
              completedAt: now,
            },
            version: (previous.version ?? 0) + 1,
            updatedAt: now,
          }
          yield* sessions.setGoalState({ sessionID: ctx.sessionID, goalState: next })

          const summaryLine = params.summary?.trim() ? `\nWhat was done: ${params.summary.trim()}` : ""
          const evidenceLines = evidence.map((item) => `  - ${item.dod} → ${item.proof}`)
          const blockerLines = unverified.map((item) => `  - BLOCKED: ${item.dod} → ${item.reason}`)
          return responseWithOutput(
            {
              status: "ok",
              action: "complete",
              updatedFields: ["status", "completion", ...(findingsChanged ? ["findings"] : [])],
              warnings: unverified.map((item) => `Unverified DoD item: ${item.dod} (${item.reason})`),
              goalState: next,
            },
            [
              outcome === "blocked"
                ? "Objective marked as BLOCKED (external obstacle recorded)."
                : "Objective marked as completed (evidence-gated).",
              `Objective: ${previous.goal}${summaryLine}`,
              ...(evidenceLines.length > 0 ? ["Evidence:", ...evidenceLines] : []),
              ...(blockerLines.length > 0 ? ["Blockers:", ...blockerLines] : []),
              outcome === "blocked"
                ? "Report the blocker and await the user's next objective."
                : "Await the user's next objective.",
            ].join("\n"),
          )
        }),
    } satisfies Tool.DefWithoutID<typeof CompleteParameters, Metadata>
  })
}

export const CompleteObjectifTool = Tool.define<typeof CompleteParameters, Metadata, Session.Service>(
  "complete_objectif",
  completeToolDefinition(),
)
export const CompleteObjectiveTool = Tool.define<typeof CompleteParameters, Metadata, Session.Service>(
  "complete_objective",
  completeToolDefinition(),
)
