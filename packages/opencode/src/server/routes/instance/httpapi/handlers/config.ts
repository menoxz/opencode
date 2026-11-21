import { Agent } from "@/agent/agent"
import { Config } from "@/config/config"
import { Provider } from "@/provider/provider"
import * as InstanceState from "@/effect/instance-state"
import { Effect } from "effect"
import { HttpApiBuilder } from "effect/unstable/httpapi"
import { InstanceHttpApi } from "../api"
import { markInstanceForDisposal } from "../lifecycle"

export const configHandlers = HttpApiBuilder.group(InstanceHttpApi, "config", (handlers) =>
  Effect.gen(function* () {
    const providerSvc = yield* Provider.Service
    const configSvc = yield* Config.Service
    const agentSvc = yield* Agent.Service

    const get = Effect.fn("ConfigHttpApi.get")(function* () {
      return yield* configSvc.get()
    })

    const update = Effect.fn("ConfigHttpApi.update")(function* (ctx) {
      yield* configSvc.update(ctx.payload)
      if (Config.patchNeedsInstanceRebuild(ctx.payload)) {
        yield* markInstanceForDisposal(yield* InstanceState.context)
        return ctx.payload
      }
      // Apply the patch to the live instance instead of disposing it. Disposal tears down the
      // instance scope, which interrupts every run in flight in this directory and leaves
      // `MessageAbortedError: Aborted` in their transcripts — measured 2026-11-21, twice, at the
      // second a QA subagent saved a permission. `Agent.reload()` drops the config cache and
      // rebuilds agent definitions (permission rules included), so the running session picks the
      // new value up on its next tool call.
      yield* agentSvc.reload()
      return ctx.payload
    })

    const providers = Effect.fn("ConfigHttpApi.providers")(function* () {
      const providers = yield* providerSvc.list()
      return {
        providers: Object.values(providers).map(Provider.toPublicInfo),
        default: Provider.defaultModelIDs(providers),
      }
    })

    return handlers.handle("get", get).handle("update", update).handle("providers", providers)
  }),
)
