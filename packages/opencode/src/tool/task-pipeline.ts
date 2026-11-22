import { Schema } from "effect"

/**
 * Un pipeline de sous-agents : plusieurs `task` exécutés dans le même appel, avec des barrières.
 *
 * La règle de sûreté tient en une ligne : deux étapes n'écrivent jamais en même temps. Une vague ne
 * se parallélise que si toutes ses étapes déclarent `access: "read"` ; une étape d'écriture (le
 * défaut, donc le choix sûr quand le modèle ne déclare rien) occupe seule sa vague. C'est ce qui
 * distingue ce mode du DAG parallèle du dépôt, resté éteint faute de verrous de chemins.
 */
export const MAX_PIPELINE_STEPS = 8
export const MAX_STEP_OUTPUT_CHARS = 2000

export const PipelineStepSchema = Schema.Struct({
  id: Schema.String.annotate({
    description: "Unique step id, referenced by `after` and by ${steps.<id>.output} / ${steps.<id>.session}",
  }),
  subagent_type: Schema.String.annotate({ description: "Sub-agent type to run for this step" }),
  prompt: Schema.String.annotate({ description: "Self-contained brief for this step, same rules as a task prompt" }),
  after: Schema.optional(Schema.Array(Schema.String)).annotate({
    description: "Step ids that must have completed before this step starts",
  }),
  access: Schema.optional(Schema.Literals(["read", "write"])).annotate({
    description:
      'read: may run at the same time as another read step. write (default): gets its own wave, never concurrent.',
  }),
})

export type PipelineStep = Schema.Schema.Type<typeof PipelineStepSchema>

export type PipelineStepState = "completed" | "partial" | "failed" | "skipped"

export interface PipelineStepResult {
  id: string
  agent: string
  state: PipelineStepState
  sessionID?: string
  output: string
  reason?: string
}

function firstById(steps: readonly PipelineStep[]) {
  const map = new Map<string, PipelineStep>()
  for (const step of steps) if (!map.has(step.id)) map.set(step.id, step)
  return map
}

/** Cycle le plus court trouvé, ou `undefined` si le graphe est acyclique. */
export function pipelineCycle(steps: readonly PipelineStep[]): string[] | undefined {
  const byId = firstById(steps)
  const visiting = new Set<string>()
  const visited = new Set<string>()
  const stack: string[] = []

  function visit(id: string): string[] | undefined {
    if (visiting.has(id)) return [...stack.slice(stack.indexOf(id)), id]
    if (visited.has(id)) return undefined
    const step = byId.get(id)
    if (!step) return undefined
    visiting.add(id)
    stack.push(id)
    for (const dep of step.after ?? []) {
      const found = visit(dep)
      if (found) return found
    }
    stack.pop()
    visiting.delete(id)
    visited.add(id)
    return undefined
  }

  for (const step of steps) {
    const found = visit(step.id)
    if (found) return found
  }
  return undefined
}

/** Erreurs bloquantes, en clair. Un tableau vide signifie « exécutable ». */
export function validatePipelineSteps(steps: readonly PipelineStep[]): string[] {
  if (steps.length === 0) return ["a pipeline needs at least one step"]

  const errors: string[] = []
  if (steps.length > MAX_PIPELINE_STEPS) errors.push(`a pipeline is limited to ${MAX_PIPELINE_STEPS} steps`)

  const ids = new Set<string>()
  for (const step of steps) {
    const id = step.id?.trim()
    if (!id) {
      errors.push("every step needs a non-empty id")
      continue
    }
    if (ids.has(id)) errors.push(`duplicate step id: ${id}`)
    ids.add(id)
  }

  if (!steps.every((step) => step.subagent_type?.trim())) errors.push("every step needs a subagent_type")
  if (!steps.every((step) => step.prompt?.trim())) errors.push("every step needs a prompt")

  for (const step of steps) {
    for (const dep of step.after ?? []) {
      if (dep === step.id) errors.push(`step ${step.id} cannot depend on itself`)
      else if (!ids.has(dep)) errors.push(`step ${step.id} depends on unknown step: ${dep}`)
    }
  }

  const cycle = pipelineCycle(steps)
  if (cycle) errors.push(`pipeline dependency cycle: ${cycle.join(" -> ")}`)

  return [...new Set(errors)]
}

/** Vagues topologiques : les étapes d'une vague n'attendent plus rien. */
export function pipelineWaves(steps: readonly PipelineStep[]): string[][] {
  const remaining = firstById(steps)
  const done = new Set<string>()
  const waves: string[][] = []

  while (remaining.size > 0) {
    const wave = [...remaining.values()]
      .filter((step) => (step.after ?? []).every((dep) => done.has(dep)))
      .map((step) => step.id)
    if (wave.length === 0) break
    for (const id of wave) {
      remaining.delete(id)
      done.add(id)
    }
    waves.push(wave)
  }

  return waves
}

/** Une vague ne se parallélise que si toutes ses étapes sont explicitement en lecture seule. */
export function waveRunsTogether(steps: readonly PipelineStep[]): boolean {
  return steps.length > 1 && steps.every((step) => step.access === "read")
}

/**
 * Substitution bornée : `${steps.<id>.output}` et `${steps.<id>.session}`.
 *
 * Bornée parce qu'une chaîne de sous-agents qui se repasse des transcriptions entières gonfle le
 * contexte du dernier maillon sans rien prouver. L'artefact sur disque reste le bon canal.
 */
export function applyStepRefs(
  prompt: string,
  results: ReadonlyMap<string, PipelineStepResult>,
  limit = MAX_STEP_OUTPUT_CHARS,
): string {
  return prompt.replace(/\$\{steps\.([A-Za-z0-9_-]+)\.(output|session)\}/g, (match, id: string, field: string) => {
    const result = results.get(id)
    if (!result) return match
    if (field === "session") return result.sessionID ?? ""
    const text = result.output.trim()
    if (text.length <= limit) return text
    return `${text.slice(0, limit)}\n… [${text.length - limit} chars omitted]`
  })
}

function escapeAttribute(value: string) {
  return value.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;")
}

/** Rapport agrégé rendu au parent : un bloc, l'état par étape, la sortie de chaque étape. */
export function renderPipeline(results: readonly PipelineStepResult[]): string {
  const body = results.map((result) => {
    const attrs = [
      `id="${escapeAttribute(result.id)}"`,
      `agent="${escapeAttribute(result.agent)}"`,
      `state="${result.state}"`,
      ...(result.sessionID ? [`session="${result.sessionID}"`] : []),
    ].join(" ")
    if (result.state === "skipped")
      return `<step ${attrs} reason="${escapeAttribute(result.reason ?? "dependency did not complete")}" />`
    return [`<step ${attrs}>`, result.output, "</step>"].join("\n")
  })

  const completed = results.filter((result) => result.state === "completed" || result.state === "partial").length
  const overall =
    completed === results.length ? "completed" : completed === 0 ? "failed" : "partial"

  return [
    `<pipeline state="${overall}" steps="${results.length}">`,
    ...body,
    "<guidance>Each step is a real sub-agent session: its id stays resumable. A skipped step names the dependency that did not complete; re-run only what that dependency invalidated.</guidance>",
    "</pipeline>",
  ].join("\n")
}
