import { generationTokensPerSecond, type TokenSpeedPart } from "@opencode-ai/core/util/token-speed"
import { Locale } from "@/util/locale"

const money = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
})

export const helpUsageHints = ["Type @ to tag files in the prompt.", "Type / to open commands."] as const

export function formatCost(cost: number, options?: { approximate?: boolean }) {
  if (!Number.isFinite(cost) || cost <= 0) return undefined
  // `≈` marks a price-table estimate rather than a billed amount: the numbers come from the
  // model registry, never from the provider's invoice.
  return options?.approximate ? `≈${money.format(cost)}` : money.format(cost)
}

export type CostSession = { id: string; parentID?: string; cost?: number }

/**
 * Cost of one session **plus every session it spawned**, in the shape the readout needs.
 *
 * A session's own `cost` only covers its own steps. Sub-agents run in their own session, so a
 * turn that delegated work cost more than the line showed: measured here, a parent at $1.98 had
 * $1.32 of children, another at $2.59 had $0.03. Summing the descendants is what answers "what
 * did this turn cost", which is the question the readout is asked.
 *
 * `descendants` is returned so the caller can mark the number as an estimate only when it
 * actually aggregates something; a session that spawned nothing reports its own exact subtotal.
 * A cycle or a duplicate parent link is skipped rather than counted twice.
 */
export function sessionCostTree(sessions: readonly CostSession[], sessionID: string) {
  const byParent = new Map<string, CostSession[]>()
  for (const item of sessions) {
    if (!item.parentID) continue
    const siblings = byParent.get(item.parentID)
    if (siblings) siblings.push(item)
    else byParent.set(item.parentID, [item])
  }

  const root = sessions.find((item) => item.id === sessionID)
  const seen = new Set<string>([sessionID])
  const queue = [sessionID]
  let spawned = 0
  while (queue.length > 0) {
    const id = queue.shift()!
    for (const child of byParent.get(id) ?? []) {
      if (seen.has(child.id)) continue
      seen.add(child.id)
      spawned += child.cost ?? 0
      queue.push(child.id)
    }
  }

  const own = root?.cost ?? 0
  return { own, total: own + spawned, descendants: seen.size - 1 }
}

export function formatFileTagHint() {
  return "@ tag files"
}

export function formatTaggedFileCount(count: number) {
  if (count <= 0) return undefined
  return `${count.toLocaleString()} ${count === 1 ? "file" : "files"} tagged`
}

export function formatTokensPerSecond(input: {
  parts?: readonly TokenSpeedPart[]
  output: number
  reasoning: number
}) {
  const value = generationTokensPerSecond(input)
  if (value === undefined) return undefined
  return value >= 10 ? Math.round(value).toLocaleString() : value.toFixed(1)
}

export function formatPromptUsage(input: {
  input: number
  output: number
  reasoning: number
  cache: { read: number; write: number }
  parts?: readonly TokenSpeedPart[]
  cost: number
  contextLimit?: number
}) {
  const tokens = input.input + input.output + input.reasoning + input.cache.read + input.cache.write
  if (tokens <= 0) return undefined
  const pct = input.contextLimit ? `${Math.round((tokens / input.contextLimit) * 100)}%` : undefined
  const speed = formatTokensPerSecond({
    parts: input.parts,
    output: input.output,
    reasoning: input.reasoning,
  })
  return {
    context: pct ? `${Locale.number(tokens)} (${pct})` : Locale.number(tokens),
    cost: input.cost > 0 ? money.format(input.cost) : undefined,
    tokensPerSecond: speed ? `${speed} tok/s` : undefined,
  }
}
