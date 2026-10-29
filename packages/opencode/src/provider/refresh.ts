import { InstanceStore } from "@/project/instance-store"
import { Effect, Option } from "effect"
import { Provider } from "./provider"

/**
 * The services a credential refresh needs, resolved without requiring them.
 *
 * `R` stays `never` on purpose: the routes that write credentials are built by harnesses that
 * provide only part of the graph, and a missing `Provider` (or instance store) must skip the
 * refresh, not make the route impossible to build.
 */
export const services = Effect.gen(function* () {
  return {
    provider: Option.getOrUndefined(yield* Effect.serviceOption(Provider.Service)),
    store: Option.getOrUndefined(yield* Effect.serviceOption(InstanceStore.Service)),
  }
})

export type Services = Effect.Success<typeof services>

/**
 * Rebuilds the provider state of every live instance after a credential write.
 *
 * `Provider` reads `auth.json` once, when it builds an instance's state, and caches the SDK
 * clients derived from those keys (`provider/provider.ts`, the `InstanceState.make` closure).
 * A credential written after that point is therefore invisible to the server: the next request
 * keeps the old key, and a key saved from `/connect` looks rejected by the provider until a
 * restart. Dropping the cached state — rather than disposing the instances, as the TUI did
 * client-side — is what `Config` does for the same reason (`handlers/global.ts`,
 * `refreshConfig`): it applies to the next request without aborting the turn in flight.
 *
 * Every route that writes credentials calls this, so the invariant does not depend on a client
 * remembering an extra `instance.dispose()`.
 */
export const refresh = Effect.fnUntraced(function* (deps: Services) {
  if (!deps.provider || !deps.store) {
    yield* Effect.logWarning(
      "credentials changed but the provider or instance store is unavailable; live instances keep their cached provider state",
    )
    return
  }
  for (const directory of deps.store.directories()) {
    yield* deps.store
      .provide({ directory }, deps.provider.invalidate())
      .pipe(Effect.catchCause((cause) => Effect.logWarning("provider refresh failed", { directory, cause })))
  }
})

export * as ProviderRefresh from "./refresh"
