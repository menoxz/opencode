import type { Config } from "@/config/config"
import type { Provider } from "@/provider/provider"
import { ProviderTransform } from "@/provider/transform"
import * as Log from "@opencode-ai/core/util/log"
import type { MessageV2 } from "./message-v2"

const COMPACTION_BUFFER = 20_000
const DEFAULT_THRESHOLD = 0.95
const READ_HEAVY_FRACTION = 0.8
const READ_HEAVY_MIN_TOKENS = 20_000
const CHARS_PER_TOKEN = 4
const INSPECTION_TOOLS = new Set(["read", "grep", "glob", "inspect_batch", "repo_overview"])
const log = Log.create({ service: "session.overflow" })

// Compacting is not free: it rewrites the whole prompt prefix, which throws away
// the provider cache, and it spends a summarisation call that reads the entire
// context. Roughly 2.50 $ at a 256k context, against ~0.06 $/turn saved by
// carrying a smaller one — it only pays back after ~40 turns. So compact late,
// just short of the usable window rather than well inside it. A lower value is
// only worth it when the provider cache is unavailable.
function threshold(cfg: Config.Info) {
  const configured = cfg.compaction?.threshold
  if (configured === undefined) return DEFAULT_THRESHOLD
  return Math.min(1, Math.max(0.1, configured))
}

export function limits(input: { cfg: Config.Info; model: Provider.Model; outputTokenMax?: number }) {
  const context = input.model.limit.context
  const maxOutput = ProviderTransform.maxOutputTokens(input.model, input.outputTokenMax)
  const reserved = input.cfg.compaction?.reserved ?? Math.min(COMPACTION_BUFFER, maxOutput)
  // `reserved` est le SEUL prélèvement sur la fenêtre. `maxOutput` déclare une intention (ce
  // qu'une réponse peut consommer), pas une taille attendue : le soustraire amputait la fenêtre
  // utile de la limite de sortie elle-même. Mesure du 2026-11-16 sur `deepseek-v4.1-flash`
  // (context 1 000 000, limit.output 384 000) : `usable` tombait à 616 000 au lieu de 980 000 —
  // 364 000 tokens de fenêtre perdue pour un chiffre qui ne décrit aucune réponse réelle.
  const usable = context === 0
    ? 0
    : input.model.limit.input
      ? Math.max(0, input.model.limit.input - reserved)
      : Math.max(0, context - reserved)

  return {
    context,
    input: input.model.limit.input,
    maxOutput,
    reserved,
    usable,
  }
}

export function tokenCount(tokens: MessageV2.Assistant["tokens"]) {
  // Prefer provider-reported total when it is non-zero; otherwise use the already-recorded parts.
  // This avoids any expensive recounting while preserving the previous undercount guard for total=0.
  return tokens.total || tokens.input + tokens.output + tokens.cache.read + tokens.cache.write
}

function inspectionTokens(messages: MessageV2.WithParts[]) {
  let chars = 0
  for (let messageIndex = messages.length - 1; messageIndex >= 0; messageIndex--) {
    const message = messages[messageIndex]!
    if (message.info.role === "assistant" && message.info.summary) break
    if (message.parts.some((part) => part.type === "compaction")) break
    for (const part of message.parts) {
      if (part.type !== "tool" || !INSPECTION_TOOLS.has(part.tool) || part.state.status !== "completed") continue
      chars += part.state.output.length
    }
  }
  return Math.ceil(chars / CHARS_PER_TOKEN)
}

function modelLabel(model: Provider.Model) {
  return `${model.providerID}/${model.id}`
}

/**
 * Read-heavy classification shared with compaction. A window dominated by
 * inspection output is exactly the one that must not lose its recent bytes:
 * compaction would summarise away the files the model just read and force it to
 * fetch them again.
 */
export function isReadHeavy(messages: MessageV2.WithParts[], cfg: Config.Info) {
  return inspectionTokens(messages) >= (cfg.compaction?.read_heavy_min_tokens ?? READ_HEAVY_MIN_TOKENS)
}

export function usable(input: { cfg: Config.Info; model: Provider.Model; outputTokenMax?: number }) {
  return limits(input).usable
}

/**
 * Fenêtre que la politique de compaction garantit encore libre au moment où elle déclenche : elle
 * compacte à `usable × threshold`, donc il reste `usable × (1 − threshold)` — 5 % par défaut.
 *
 * C'est la borne PIRE-CAS, pour les appelants qui ne connaissent pas la taille du prompt.
 */
export function guaranteedRemainder(input: { model: Provider.Model; outputTokenMax?: number }) {
  const limit = limits({ cfg: {} as Config.Info, model: input.model, outputTokenMax: input.outputTokenMax })
  const proportional = Math.floor(limit.usable * DEFAULT_THRESHOLD)
  return Math.max(0, limit.usable - proportional)
}

/**
 * Place réellement disponible pour une sortie, sachant ce que le prompt occupe déjà :
 * `usable − reserved − promptTokens`.
 *
 * Remplace la borne pire-cas quand le prompt est connu : sur `deepseek-v4.1-flash`
 * (usable 980 000, reserved 20 000), un prompt de 175 000 tokens laisse **785 000** tokens, donc
 * le plafond de sortie de 128 000 s'applique en entier — et se resserre de lui-même à mesure que
 * la session se remplit, jusqu'à ce que la compaction rende la main.
 *
 * `reserved` est re-prélevé ici pour que l'estimation du prompt puisse se tromper un peu sans
 * faire déborder la fenêtre : c'est le même coussin que la compaction, employé comme marge d'erreur.
 */
export function availableForOutput(input: {
  model: Provider.Model
  outputTokenMax?: number
  promptTokens?: number
}) {
  if (input.promptTokens === undefined || input.promptTokens <= 0) {
    return guaranteedRemainder({ model: input.model, outputTokenMax: input.outputTokenMax })
  }
  const limit = limits({ cfg: {} as Config.Info, model: input.model, outputTokenMax: input.outputTokenMax })
  return Math.max(0, limit.usable - limit.reserved - input.promptTokens)
}

// A provider that bills cached input far below fresh input (Anthropic-style
// `cache_read`) rewards a long, stable prefix: compacting rewrites that prefix
// and every following turn pays the full price again until the cache is rebuilt,
// which costs more than the tokens it saves. Without a cache there is nothing to
// lose, so the early read-heavy trigger stays armed.
function cacheAware(model: Provider.Model) {
  return model.cost.cache.read > 0
}

// Single source of truth for the compaction pivot, so what session_info reports
// is exactly what isOverflow enforces.
export function trigger(input: {
  cfg: Config.Info
  model: Provider.Model
  outputTokenMax?: number
  inspected?: number
}) {
  const limit = limits(input)
  const proportional = Math.floor(limit.usable * threshold(input.cfg))
  const absolute = input.cfg.compaction?.absolute_trigger ?? proportional
  const cached = cacheAware(input.model)
  // An explicit `read_heavy_trigger` wins: the operator asked for it.
  const early =
    input.cfg.compaction?.read_heavy_trigger ??
    (cached ? undefined : Math.floor(proportional * READ_HEAVY_FRACTION))
  const readHeavy =
    early !== undefined &&
    (input.inspected ?? 0) >= (input.cfg.compaction?.read_heavy_min_tokens ?? READ_HEAVY_MIN_TOKENS)
  const arm = readHeavy ? early : undefined
  return {
    value: arm === undefined ? Math.min(proportional, absolute) : Math.min(proportional, absolute, arm),
    proportional,
    absolute,
    cacheAware: cached,
    readHeavy,
    early,
    limit,
  }
}

export function isOverflow(input: {
  cfg: Config.Info
  tokens: MessageV2.Assistant["tokens"]
  model: Provider.Model
  outputTokenMax?: number
  sessionID?: string
  messages?: MessageV2.WithParts[]
}) {
  if (input.cfg.compaction?.auto === false) {
    log.debug("context overflow skipped", {
      reason: "compaction disabled",
      model: modelLabel(input.model),
      session: input.sessionID,
    })
    return false
  }

  const limit = limits(input)
  if (limit.context === 0) {
    log.debug("context overflow skipped", {
      reason: "model has no context limit",
      model: modelLabel(input.model),
      session: input.sessionID,
    })
    return false
  }

  const count = tokenCount(input.tokens)
  const inspected = input.messages ? inspectionTokens(input.messages) : 0
  const computed = trigger({
    cfg: input.cfg,
    model: input.model,
    outputTokenMax: input.outputTokenMax,
    inspected,
  })
  const result = count >= computed.value
  log.debug("context overflow evaluated", {
    result,
    reason: result ? "token count reached usable context threshold" : "token count below usable context threshold",
    model: modelLabel(input.model),
    session: input.sessionID,
    tokens: count,
    inspected,
    readHeavy: computed.readHeavy,
    cacheAware: computed.cacheAware,
    earlyReadHeavy: computed.early,
    trigger: computed.value,
    usable: computed.limit.usable,
    context: computed.limit.context,
    input: computed.limit.input,
    maxOutput: computed.limit.maxOutput,
    reserved: computed.limit.reserved,
  })
  return result
}
