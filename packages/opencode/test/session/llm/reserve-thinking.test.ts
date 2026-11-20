import { describe, expect, test } from "bun:test"
import { ProviderTransform } from "@/provider/transform"
import { reserveThinking } from "@/session/llm/request"

// Reproduit le refus « max_tokens: 144000 > 128000 » de claude-opus-5-5 en variante `high` :
// l'AI SDK Anthropic additionne maxOutputTokens et thinking.budgetTokens.
const opus55: any = {
  id: "claude-opus-5-5",
  providerID: "anthropic",
  api: { id: "claude-opus-5-5", url: "https://api.anthropic.com", npm: "@ai-sdk/anthropic" },
  capabilities: { reasoning: true },
  limit: { context: 1_000_000, output: 128_000 },
}

const sentByAnthropicSdk = (maxOutputTokens: number, options: any) =>
  maxOutputTokens + (options?.thinking?.budgetTokens ?? 0)

describe("reserveThinking", () => {
  test("variante high d'Opus 5.5 : la somme envoyée reste sous la limite du modèle", () => {
    const high = ProviderTransform.variants(opus55).high
    expect(high?.thinking?.budgetTokens).toBe(16_000)
    const requested = ProviderTransform.maxOutputTokens(opus55)
    expect(sentByAnthropicSdk(requested, high)).toBe(144_000)

    const fixed = reserveThinking(requested, opus55.limit.output, high)
    expect(sentByAnthropicSdk(fixed, high)).toBeLessThanOrEqual(128_000)
    expect(fixed).toBe(112_000)
  })

  test("variante max : budget 31 999 retiré aussi", () => {
    const max = ProviderTransform.variants(opus55).max
    const fixed = reserveThinking(128_000, opus55.limit.output, max)
    expect(sentByAnthropicSdk(fixed, max)).toBeLessThanOrEqual(128_000)
  })

  test("sans budget de réflexion, rien ne change", () => {
    expect(reserveThinking(128_000, 128_000, {})).toBe(128_000)
    expect(reserveThinking(128_000, 128_000, undefined)).toBe(128_000)
    expect(reserveThinking(50_000, 128_000, { thinking: { type: "adaptive" } })).toBe(50_000)
  })

  test("une demande déjà bornée plus bas reste inchangée", () => {
    expect(reserveThinking(20_000, 128_000, { thinking: { budgetTokens: 16_000 } })).toBe(20_000)
  })
})
