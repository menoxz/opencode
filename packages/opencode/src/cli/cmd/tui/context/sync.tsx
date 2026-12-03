import type {
  Message,
  Agent,
  Provider,
  Session,
  Part,
  Config,
  Todo,
  Command,
  PermissionRequest,
  QuestionRequest,
  LspStatus,
  McpStatus,
  McpResource,
  FormatterStatus,
  SessionStatus,
  ProviderListResponse,
  ProviderAuthMethod,
  VcsInfo,
} from "@opencode-ai/sdk/v2"
import { createStore, produce, reconcile } from "solid-js/store"
import { markPerfBreadcrumb } from "../util/perf-breadcrumb"
import { useProject } from "@tui/context/project"
import { useEvent } from "@tui/context/event"
import { useSDK } from "@tui/context/sdk"
import { Binary } from "@opencode-ai/core/util/binary"
import { createSimpleContext } from "./helper"
import type { Snapshot } from "@/snapshot"
import { useExit } from "./exit"
import { useArgs } from "./args"
import { batch, createEffect, on, onMount } from "solid-js"
import * as Log from "@opencode-ai/core/util/log"
import { emptyConsoleState, type ConsoleState } from "@/config/console-state"
import path from "path"
import { useKV } from "./kv"
import { aggregateFailures } from "./aggregate-failures"
import { isTransientError, retryTransient } from "@/util/transient-error"
import {
  SESSION_EXTRA_DIRECTORIES_KEY,
  SESSION_FETCH_LIMIT,
  addDirectory as addWatchedDirectory,
  folderKey,
  isRecentSession,
  mergeSessions as mergeSessionsInto,
  pendingDirectories,
  removeDirectory as removeWatchedDirectory,
  createSingleFlight,
  sessionAgeCutoff,
  setExtraDirectories,
  shouldRebootstrapOnReconnect,
  watchedDirectories,
} from "./session-scope"
import { existsSync } from "fs"

export const { use: useSync, provider: SyncProvider } = createSimpleContext({
  name: "Sync",
  init: () => {
    const [store, setStore] = createStore<{
      status: "loading" | "partial" | "complete"
      provider: Provider[]
      provider_default: Record<string, string>
      provider_next: ProviderListResponse
      console_state: ConsoleState
      provider_auth: Record<string, ProviderAuthMethod[]>
      agent: Agent[]
      command: Command[]
      permission: {
        [sessionID: string]: PermissionRequest[]
      }
      question: {
        [sessionID: string]: QuestionRequest[]
      }
      config: Config
      session: Session[]
      session_status: {
        [sessionID: string]: SessionStatus
      }
      session_diff: {
        [sessionID: string]: Snapshot.FileDiff[]
      }
      todo: {
        [sessionID: string]: Todo[]
      }
      message: {
        [sessionID: string]: Message[]
      }
      part: {
        [messageID: string]: Part[]
      }
      lsp: LspStatus[]
      mcp: {
        [key: string]: McpStatus
      }
      mcp_resource: {
        [key: string]: McpResource
      }
      formatter: FormatterStatus[]
      vcs: VcsInfo | undefined
    }>({
      provider_next: {
        all: [],
        default: {},
        connected: [],
      },
      console_state: emptyConsoleState,
      provider_auth: {},
      config: {},
      status: "loading",
      agent: [],
      permission: {},
      question: {},
      command: [],
      provider: [],
      provider_default: {},
      session: [],
      session_status: {},
      session_diff: {},
      todo: {},
      message: {},
      part: {},
      lsp: [],
      mcp: {},
      mcp_resource: {},
      formatter: [],
      vcs: undefined,
    })

    const event = useEvent()
    const project = useProject()
    const sdk = useSDK()
    const kv = useKV()

    // Memory retention. A session's history is unbounded on the server (some run
    // to thousands of messages and hundreds of megabytes), so the client keeps
    // only a bounded window of it: the latest messages of the session being
    // viewed, and at most MAX_SYNCED_SESSIONS sessions hydrated at once. Without
    // this the store grows without limit as the TUI opens more sessions (the
    // recall 6 GB RSS regression).
    // Restored to the pre-regression cap (ca06b3c16 removed both): the TUI keeps
    // the newest 100 messages per session. Full history is no longer hydrated in
    // real time; use the /logs page export for the complete session.
    const MESSAGE_RETENTION = 100
    const SESSION_MESSAGE_LIMIT = 100
    const MAX_SYNCED_SESSIONS = 8
    const fullSyncedSessions = new Set<string>()

    function scopedPath(): string | undefined {
      if (!project.data.instance.path.worktree || !project.data.instance.path.directory) return undefined
      return path
        .relative(path.resolve(project.data.instance.path.worktree), project.data.instance.path.directory)
        .replaceAll("\\", "/")
    }

    /** The folder sessions are created in by default: the instance's current directory, absolute. */
    function currentDirectory(): string | undefined {
      return project.data.instance.path.directory || undefined
    }

    /** The folders the user added to the list, on top of the current one. */
    function storedExtraDirectories(): string[] {
      const stored = kv.get(SESSION_EXTRA_DIRECTORIES_KEY, [])
      if (!Array.isArray(stored)) return []
      const directories = stored.filter((item): item is string => typeof item === "string")
      // Mirror to the event filter, which cannot reach the kv context: a session added to the
      // workspace runs in its own project, and its events would otherwise be dropped.
      setExtraDirectories(directories)
      return directories
    }


    /**
     * Folder identities already read into the store.
     *
     * A folder the user added is read once, at startup, so opening it later does not pay a second
     * server instance; and a refresh re-reads exactly the folders the list shows instead of
     * collapsing back to the launch folder, which would silently empty every added one.
     */
    const loadedDirectories = new Set<string>()

    /** The folders the list shows: the launch folder, plus the ones the user added. */
    function watchedDirectoryList(): string[] {
      return watchedDirectories(currentDirectory(), storedExtraDirectories())
    }

    /**
     * Sessions for one watched folder. Inside the worktree the server matches the portable `path`,
     * which also covers the sub-folders; a folder added from outside it can only be named by its
     * absolute directory.
     */
    async function listDirectory(directory: string, cutoff: number) {
      const relative = directory === currentDirectory() ? scopedPath() : undefined
      const page = await sdk.client.session.list({
        start: cutoff,
        limit: SESSION_FETCH_LIMIT,
        ...(relative ? { path: relative } : { directory }),
      })
      const sessions = (page.data ?? []).filter((session) => isRecentSession(session, cutoff))
      // Recorded only once the read succeeded: a folder whose instance failed is still left to read.
      loadedDirectories.add(folderKey(directory))
      return sessions
    }

    /** One list out of several folders' pages, ordered by id because the store binary-searches it. */
    function mergeSessions(pages: readonly (readonly Session[])[]): Session[] {
      return pages.reduce<Session[]>((merged, page) => mergeSessionsInto(merged, page), [])
    }

    /**
     * Reads one folder and merges its sessions into the store, so several folders can be shown at
     * once: a folder added later must not replace the ones already there.
     */
    async function loadDirectory(directory: string) {
      const fetched = await listDirectory(directory, sessionAgeCutoff(Date.now()))
      // The user may have removed the folder while this read was in flight: merging it anyway would
      // put its sessions back after the refresh that took them out.
      if (!watchedDirectoryList().some((item) => folderKey(item) === folderKey(directory))) return
      const loaded = new Set(fetched.map((session) => session.id))
      const merged = [...store.session.filter((session) => !loaded.has(session.id)), ...fetched].toSorted((a, b) =>
        a.id.localeCompare(b.id),
      )
      setStore("session", reconcile(merged))
    }

    /**
     * The listing the bar shows: the current folder, plus the folders the user added on top of it.
     *
     * Only the current folder is read here, so the bar paints without waiting for the added ones;
     * `hydrateAddedDirectories` reads those right after, in the background.
     *
     * Sessions older than the bound are dropped, and the result stays sorted by id because the store
     * binary-searches it.
     */
    async function listSessions() {
      const current = currentDirectory()
      if (!current) return []
      return mergeSessions([await listDirectory(current, sessionAgeCutoff(Date.now()))])
    }

    /**
     * Reads the folders the user added, so their sessions appear whatever folder the TUI was
     * launched in — a folder added in an earlier run is part of the list, not a row to open first.
     *
     * Deliberately detached from the first paint and sequential: naming a folder is not free on the
     * server (it bootstraps its own instance: config, file watcher, LSP), so the launch folder is
     * shown first and the added ones land one at a time instead of all at once. A folder that no
     * longer exists is skipped rather than bootstrapped, and a folder that fails is logged and
     * leaves the others alone.
     */
    let hydrating: Promise<void> | undefined
    let rehydrate = false

    /**
     * Forgets which folders were read, so the next hydration reads them again.
     *
     * The server rebuilds its per-directory caches on `server.instance.disposed` (any global
     * config change disposes every instance), and `bootstrap` then replaces the session store
     * with the launch folder alone. Keeping the read marks made every added folder stay at zero
     * sessions for the rest of the TUI's life — measured: `+/opencode-fork 0` while the server
     * listed 82 sessions for it, and the resumed session's pane empty because its folder was
     * never re-read.
     */
    function forgetReadFolders() {
      loadedDirectories.clear()
    }

    function hydrateAddedDirectories(): Promise<void> {
      if (hydrating) {
        // A pass is in flight: it has to run again for the folders it has not reached, and for
        // the ones a disposal put back in the queue. Serialised rather than forked so two passes
        // never rebuild the session store from the same stale copy.
        rehydrate = true
        return hydrating
      }
      hydrating = (async () => {
        do {
          rehydrate = false
          for (const directory of pendingDirectories(loadedDirectories, currentDirectory(), storedExtraDirectories())) {
            if (!existsSync(directory)) continue
            try {
              await loadDirectory(directory)
            } catch (error) {
              Log.Default.error("failed to list an added folder", {
                directory,
                error: error instanceof Error ? error.message : String(error),
              })
            }
          }
        } while (rehydrate)
      })().finally(() => {
        hydrating = undefined
      })
      return hydrating
    }

    event.subscribe((event, { workspace }) => {
      // Fil d'Ariane : si le thread principal se fige pendant le traitement d'un événement, le
      // détecteur de stall journalise ce libellé (et la taille de la charge utile des parts).
      markPerfBreadcrumb(
        `sse:${event.type}`,
        event.type === "message.part.updated"
          ? JSON.stringify(event.properties.part).length
          : event.type === "message.part.delta"
            ? event.properties.delta.length
            : undefined,
      )
      switch (event.type) {
        case "server.instance.disposed":
          // The instance that answered the last read is gone: `bootstrap` clears the read marks
          // itself and re-reads every folder, so the added ones are read again too. A disposal is
          // not fatal: the server survives and the next event reboots the read; killing the TUI
          // here would abandon the session for a reload.
          void bootstrap({ fatal: false }).catch(() => undefined)
          break
        case "permission.replied": {
          const requests = store.permission[event.properties.sessionID]
          if (!requests) break
          const match = Binary.search(requests, event.properties.requestID, (r) => r.id)
          if (!match.found) break
          setStore(
            "permission",
            event.properties.sessionID,
            produce((draft) => {
              draft.splice(match.index, 1)
            }),
          )
          break
        }

        case "permission.asked": {
          const request = event.properties
          const requests = store.permission[request.sessionID]
          if (!requests) {
            setStore("permission", request.sessionID, [request])
            break
          }
          const match = Binary.search(requests, request.id, (r) => r.id)
          if (match.found) {
            setStore("permission", request.sessionID, match.index, reconcile(request))
            break
          }
          setStore(
            "permission",
            request.sessionID,
            produce((draft) => {
              draft.splice(match.index, 0, request)
            }),
          )
          break
        }

        case "question.replied":
        case "question.rejected": {
          const requests = store.question[event.properties.sessionID]
          if (!requests) break
          const match = Binary.search(requests, event.properties.requestID, (r) => r.id)
          if (!match.found) break
          setStore(
            "question",
            event.properties.sessionID,
            produce((draft) => {
              draft.splice(match.index, 1)
            }),
          )
          break
        }

        case "question.asked": {
          const request = event.properties
          const requests = store.question[request.sessionID]
          if (!requests) {
            setStore("question", request.sessionID, [request])
            break
          }
          const match = Binary.search(requests, request.id, (r) => r.id)
          if (match.found) {
            setStore("question", request.sessionID, match.index, reconcile(request))
            break
          }
          setStore(
            "question",
            request.sessionID,
            produce((draft) => {
              draft.splice(match.index, 0, request)
            }),
          )
          break
        }

        case "todo.updated":
          setStore("todo", event.properties.sessionID, event.properties.todos)
          break

        case "session.diff":
          setStore("session_diff", event.properties.sessionID, event.properties.diff)
          break

        case "session.deleted": {
          const result = Binary.search(store.session, event.properties.info.id, (s) => s.id)
          if (result.found) {
            setStore(
              "session",
              produce((draft) => {
                draft.splice(result.index, 1)
              }),
            )
          }
          break
        }
        case "session.updated": {
          const result = Binary.search(store.session, event.properties.info.id, (s) => s.id)
          if (result.found) {
            setStore("session", result.index, reconcile(event.properties.info))
            break
          }
          setStore(
            "session",
            produce((draft) => {
              draft.splice(result.index, 0, event.properties.info)
            }),
          )
          break
        }

        case "session.status": {
          setStore("session_status", event.properties.sessionID, event.properties.status)
          break
        }

        case "message.updated": {
          const messages = store.message[event.properties.info.sessionID]
          if (!messages) {
            setStore("message", event.properties.info.sessionID, [event.properties.info])
            break
          }
          const result = Binary.search(messages, event.properties.info.id, (m) => m.id)
          if (result.found) {
            setStore("message", event.properties.info.sessionID, result.index, reconcile(event.properties.info))
            break
          }
          setStore(
            "message",
            event.properties.info.sessionID,
            produce((draft) => {
              draft.splice(result.index, 0, event.properties.info)
            }),
          )
          // Bound the live turn: an agent step writes two messages per call, and
          // over a long session the array would otherwise grow without limit.
          const updated = store.message[event.properties.info.sessionID]
          if (updated.length > MESSAGE_RETENTION) {
            const oldest = updated[0]
            batch(() => {
              setStore(
                "message",
                event.properties.info.sessionID,
                produce((draft) => {
                  draft.shift()
                }),
              )
              setStore(
                "part",
                produce((draft) => {
                  delete draft[oldest.id]
                }),
              )
            })
          }
          break
        }
        case "message.removed": {
          const messages = store.message[event.properties.sessionID]
          const result = Binary.search(messages, event.properties.messageID, (m) => m.id)
          if (result.found) {
            setStore(
              "message",
              event.properties.sessionID,
              produce((draft) => {
                draft.splice(result.index, 1)
              }),
            )
          }
          break
        }
        case "message.part.updated": {
          const parts = store.part[event.properties.part.messageID]
          if (!parts) {
            setStore("part", event.properties.part.messageID, [event.properties.part])
            break
          }
          const result = Binary.search(parts, event.properties.part.id, (p) => p.id)
          if (result.found) {
            setStore("part", event.properties.part.messageID, result.index, reconcile(event.properties.part))
            break
          }
          setStore(
            "part",
            event.properties.part.messageID,
            produce((draft) => {
              draft.splice(result.index, 0, event.properties.part)
            }),
          )
          break
        }

        case "message.part.delta": {
          const parts = store.part[event.properties.messageID]
          if (!parts) break
          const result = Binary.search(parts, event.properties.partID, (p) => p.id)
          if (!result.found) break
          setStore(
            "part",
            event.properties.messageID,
            produce((draft) => {
              const part = draft[result.index]
              const field = event.properties.field as keyof typeof part
              const existing = part[field] as string | undefined
              ;(part[field] as string) = (existing ?? "") + event.properties.delta
            }),
          )
          break
        }

        case "message.part.removed": {
          const parts = store.part[event.properties.messageID]
          const result = Binary.search(parts, event.properties.partID, (p) => p.id)
          if (result.found) {
            setStore(
              "part",
              event.properties.messageID,
              produce((draft) => {
                draft.splice(result.index, 1)
              }),
            )
          }
          break
        }

        case "lsp.updated": {
          const workspace = project.workspace.current()
          void sdk.client.lsp.status({ workspace }).then((x) => setStore("lsp", x.data ?? []))
          break
        }

        case "vcs.branch.updated": {
          if (workspace === project.workspace.current()) {
            setStore("vcs", { branch: event.properties.branch })
          }
          break
        }
      }
    })

    const exit = useExit()
    const args = useArgs()

    /**
     * Two bootstraps can be asked for at once — a disposal event and a dialog's explicit call — and
     * each rebuilds the session store. They are serialised, and a caller that arrives while a pass
     * is in flight gets one pass **after** it: reusing the pass already running would answer a
     * caller that came after a disposal with state read before it.
     */
    const bootstrap = createSingleFlight((input?: { fatal?: boolean }) => runBootstrap(input))

    async function runBootstrap(input: { fatal?: boolean } = {}) {
      const fatal = input.fatal ?? true
      // A bootstrap rebuilds the session store from the launch folder, so the read marks must go:
      // keeping them left an added folder marked read, its sessions then wiped and never re-read.
      forgetReadFolders()
      const workspace = project.workspace.current()
      // Un serveur détaché qui redémarre (rechargement à chaud, reprise de port) refuse les
      // connexions quelques centaines de millisecondes : sans reprise, le bootstrap fatal
      // quittait l'application et abandonnait la session en cours (mesuré le 2026-11-26 :
      // « 4 of 5 requests failed: Unable to connect » puis sortie de la TUI).
      const projectPromise = retryTransient(() => project.sync())
      const sessionListPromise = projectPromise.then(() => retryTransient(() => listSessions()))

      // blocking - include session.list when continuing a session
      const providersPromise = retryTransient(() =>
        sdk.client.config.providers({ workspace }, { throwOnError: true }),
      )
      const providerListPromise = retryTransient(() =>
        sdk.client.provider.list({ workspace }, { throwOnError: true }),
      )
      const consoleStatePromise = sdk.client.experimental.console
        .get({ workspace }, { throwOnError: true })
        .then((x) => x.data)
        .catch(() => emptyConsoleState)
      const agentsPromise = retryTransient(() => sdk.client.app.agents({ workspace }, { throwOnError: true }))
      const configPromise = retryTransient(() => sdk.client.config.get({ workspace }, { throwOnError: true }))
      const blockingRequests: { name: string; promise: Promise<unknown> }[] = [
        { name: "config.providers", promise: providersPromise },
        { name: "provider.list", promise: providerListPromise },
        { name: "app.agents", promise: agentsPromise },
        { name: "config.get", promise: configPromise },
        { name: "project.sync", promise: projectPromise },
        ...(args.continue ? [{ name: "session.list", promise: sessionListPromise }] : []),
      ]

      await Promise.allSettled(blockingRequests.map((r) => r.promise))
        .then((settled) => {
          // Surface every failed endpoint in one labeled message instead of
          // letting the first rejection drown its siblings as unhandled
          // rejections.
          const failure = aggregateFailures(blockingRequests.map((r, i) => ({ name: r.name, result: settled[i] })))
          if (failure) throw failure
        })
        .then(async () => {
          const providersResponse = providersPromise.then((x) => x.data!)
          const providerListResponse = providerListPromise.then((x) => x.data!)
          const consoleStateResponse = consoleStatePromise
          const agentsResponse = agentsPromise.then((x) => x.data ?? [])
          const configResponse = configPromise.then((x) => x.data!)
          const sessionListResponse = args.continue ? sessionListPromise : undefined

          return Promise.all([
            providersResponse,
            providerListResponse,
            consoleStateResponse,
            agentsResponse,
            configResponse,
            ...(sessionListResponse ? [sessionListResponse] : []),
          ]).then((responses) => {
            const providers = responses[0]
            const providerList = responses[1]
            const consoleState = responses[2]
            const agents = responses[3]
            const config = responses[4]
            const sessions = responses[5]

            batch(() => {
              setStore("provider", reconcile(providers.providers))
              setStore("provider_default", reconcile(providers.default))
              setStore("provider_next", reconcile(providerList))
              setStore("console_state", reconcile(consoleState))
              setStore("agent", reconcile(agents))
              setStore("config", reconcile(config))
              // Merged, never replaced: the launch folder's page must not drop the sessions of the
              // folders already loaded. Removing a folder stays `session.refresh()`'s job alone.
              if (sessions !== undefined) setStore("session", reconcile(mergeSessionsInto(store.session, sessions)))
            })
          })
        })
        .then(async () => {
          // CA4 — une permission demandée alors qu'aucun TUI n'écoutait (session lancée en headless)
          // n'existe plus côté serveur dès que l'instance qui la portait est libérée : le rattachement
          // ne peut donc pas « retrouver » une demande vivante, il doit lire l'état courant. Sans cette
          // relecture, le panneau restait vide et la session attendait en silence. Le serveur est
          // l'autorité : on relit, on regroupe par session, et on n'écrase rien s'il n'y a rien.
          type PendingPermission = NonNullable<
            Awaited<ReturnType<typeof sdk.client.permission.list>>["data"]
          >[number]
          const pending: PendingPermission[] = await sdk.client.permission
            .list({ workspace })
            .then((x) => x.data ?? [])
            .catch(() => [])
          if (pending.length > 0) {
            const grouped: Record<string, PendingPermission[]> = {}
            for (const request of pending) {
              const key = String(request.sessionID)
              grouped[key] = grouped[key] ?? []
              grouped[key].push(request)
            }
            batch(() => setStore("permission", reconcile(grouped)))
          }
        })
        .then(() => {
          if (store.status !== "complete") setStore("status", "partial")
          // The bar paints with the launch folder alone; the folders the user added follow in the
          // background, one at a time (see `hydrateAddedDirectories`).
          void hydrateAddedDirectories()
          // non-blocking
          void Promise.all([
            ...(args.continue
              ? []
              : [
                  sessionListPromise.then((sessions) =>
                    setStore("session", reconcile(mergeSessionsInto(store.session, sessions))),
                  ),
                ]),
            consoleStatePromise.then((consoleState) => setStore("console_state", reconcile(consoleState))),
            sdk.client.command.list({ workspace }).then((x) => setStore("command", reconcile(x.data ?? []))),
            sdk.client.lsp.status({ workspace }).then((x) => setStore("lsp", reconcile(x.data ?? []))),
            sdk.client.mcp.status({ workspace }).then((x) => setStore("mcp", reconcile(x.data ?? {}))),
            sdk.client.experimental.resource
              .list({ workspace })
              .then((x) => setStore("mcp_resource", reconcile(x.data ?? {}))),
            sdk.client.formatter.status({ workspace }).then((x) => setStore("formatter", reconcile(x.data ?? []))),
            sdk.client.session.status({ workspace }).then((x) => {
              setStore("session_status", reconcile(x.data ?? {}))
            }),
            sdk.client.provider.auth({ workspace }).then((x) => setStore("provider_auth", reconcile(x.data ?? {}))),
            sdk.client.vcs.get({ workspace }).then((x) => setStore("vcs", reconcile(x.data))),
            project.workspace.sync(),
          ]).then(async () => {
            // F7 — un événement SSE émis pendant le bootstrap peut viser un magasin encore vide, donc
            // être perdu (l'abonnement est actif avant l'hydratation). Un tampon rejouerait ces
            // événements mais risquerait de doubler ceux déjà appliqués ; on fait donc une **relecture
            // de rattrapage** des deux tranches volatiles que les événements alimentent : statut des
            // sessions et permissions en attente. Coût : deux requêtes, une seule fois, à l'ouverture.
            type CatchUpPermission = NonNullable<
              Awaited<ReturnType<typeof sdk.client.permission.list>>["data"]
            >[number]
            await Promise.allSettled([
              sdk.client
                .session
                .status({ workspace })
                .then((x) => setStore("session_status", reconcile(x.data ?? {})))
                .catch(() => undefined),
              sdk.client.permission
                .list({ workspace })
                .then((x) => {
                  const grouped: Record<string, CatchUpPermission[]> = {}
                  for (const request of x.data ?? []) {
                    const key = String(request.sessionID)
                    grouped[key] = grouped[key] ?? []
                    grouped[key].push(request)
                  }
                  if (Object.keys(grouped).length > 0) setStore("permission", reconcile(grouped))
                })
                .catch(() => undefined),
            ])
            setStore("status", "complete")
          })
        })
        .catch(async (e) => {
          Log.Default.error("tui bootstrap failed", {
            error: e instanceof Error ? e.message : String(e),
            name: e instanceof Error ? e.name : undefined,
            stack: e instanceof Error ? e.stack : undefined,
          })
          if (!fatal) throw e
          // Un serveur local absent est une panne **réparable** : le superviseur (attach.ts) le
          // relance. Sortir la TUI ici rendait la panne définitive et silencieuse (mesuré le
          // 2026-12-03 : serveur disparu, TUI fermée, plus rien ne relançait rien).
          if (isTransientError(e)) {
            setTimeout(() => {
              void bootstrap({ fatal: true }).catch(() => undefined)
            }, 3000)
            return
          }
          await exit(e)
        })
    }

    onMount(() => {
      void bootstrap()
    })

    // Le flux rouvert apres une coupure ne dit rien de l'etat du serveur : un redemarrage a chaud
    // (`bun --watch`) n'emet pas `server.instance.disposed`. La premiere connexion, elle, suit le
    // `bootstrap` du montage et n'a rien a relire.
    createEffect(
      on(
        () => sdk.reconnects(),
        (count, previous) => {
          if (shouldRebootstrapOnReconnect(previous, count)) void bootstrap({ fatal: false }).catch(() => undefined)
        },
        { defer: true },
      ),
    )

    const result = {
      data: store,
      set: setStore,
      get status() {
        return store.status
      },
      get ready() {
        if (process.env.OPENCODE_FAST_BOOT) return true
        return store.status !== "loading"
      },
      get path() {
        return project.instance.path()
      },
      session: {
        get(sessionID: string) {
          const match = Binary.search(store.session, sessionID, (s) => s.id)
          if (match.found) return store.session[match.index]
          return undefined
        },
        query() {
          // One server filter cannot express the union of folders the bar shows, so the dialog only
          // narrows to the current folder when it is the sole one listed.
          if (storedExtraDirectories().length > 0) return {}
          return scopedPath() ? { path: scopedPath()! } : {}
        },
        extraDirectories() {
          return storedExtraDirectories()
        },
        async addDirectory(directory: string) {
          kv.set(SESSION_EXTRA_DIRECTORIES_KEY, addWatchedDirectory(storedExtraDirectories(), directory))
          await result.session.loadDirectory(directory)
        },
        /**
         * Reads one watched folder into the store.
         *
         * Called when the user adds or opens a folder; the folders the user already added are read
         * once at startup by `hydrateAddedDirectories`, so this is a no-op cost-wise for them.
         */
        loadDirectory,
        async removeDirectory(directory: string) {
          kv.set(SESSION_EXTRA_DIRECTORIES_KEY, removeWatchedDirectory(storedExtraDirectories(), directory))
          await result.session.refresh()
        },
        /**
         * Re-reads every folder the list shows: the launch folder, plus each added folder already
         * read. Dropping a folder the user removed from `loadedDirectories` is what takes its
         * sessions out of the list, without touching the folders that stay.
         */
        async refresh() {
          const current = folderKey(currentDirectory())
          const watched = watchedDirectoryList().filter(
            (directory) => folderKey(directory) === current || loadedDirectories.has(folderKey(directory)),
          )
          for (const key of [...loadedDirectories.keys()]) {
            if (!watched.some((directory) => folderKey(directory) === key)) loadedDirectories.delete(key)
          }
          const cutoff = sessionAgeCutoff(Date.now())
          const pages = await Promise.all(watched.map((directory) => listDirectory(directory, cutoff)))
          setStore("session", reconcile(mergeSessions(pages)))
        },
        status(sessionID: string) {
          const session = result.session.get(sessionID)
          if (!session) return "idle"
          if (session.time.compacting) return "compacting"
          const messages = store.message[sessionID] ?? []
          const last = messages.at(-1)
          if (!last) return "idle"
          if (last.role === "user") return "working"
          return last.time.completed ? "idle" : "working"
        },
        async sync(sessionID: string) {
          if (fullSyncedSessions.has(sessionID)) {
            // Refresh recency so the LRU below keeps the sessions actually used.
            fullSyncedSessions.delete(sessionID)
            fullSyncedSessions.add(sessionID)
            return
          }
          const [session, messages, todo, diff] = await Promise.all([
            sdk.client.session.get({ sessionID }, { throwOnError: true }),
            // Bounded window, not the whole history: a full fetch hydrates every
            // message and part of the session (some run to hundreds of MB), which
            // is what drove the client to multi-GB RSS. The newest messages cover
            // the live turn and recent scroll; older history stays on the server.
            // `lean: true` : version affichable des parts (métadonnées retirées, gros textes
            // coupés). Mesuré : 5,9 Mo -> ~2 Mo sur une session de 2 267 parts ; la donnée
            // complète reste disponible côté serveur en omettant ce drapeau.
            sdk.client.session.messages({ sessionID, limit: SESSION_MESSAGE_LIMIT, lean: true }),
            sdk.client.session.todo({ sessionID }),
            sdk.client.session.diff({ sessionID }),
          ])
          setStore(
            produce((draft) => {
              const match = Binary.search(draft.session, sessionID, (s) => s.id)
              if (match.found) draft.session[match.index] = session.data!
              if (!match.found) draft.session.splice(match.index, 0, session.data!)
              draft.todo[sessionID] = todo.data ?? []
              const infos: (typeof draft.message)[string] = []
              for (const message of messages.data ?? []) {
                infos.push(message.info)
                draft.part[message.info.id] = message.parts
              }
              draft.message[sessionID] = infos
              draft.session_diff[sessionID] = diff.data ?? []
            }),
          )
          fullSyncedSessions.add(sessionID)
          // Evict the least recently used session once the cap is exceeded: parts
          // are keyed by message id, so drop them via the session's message list
          // before removing the session entry.
          while (fullSyncedSessions.size > MAX_SYNCED_SESSIONS) {
            const oldest = fullSyncedSessions.values().next().value as string | undefined
            if (oldest === undefined || oldest === sessionID) break
            fullSyncedSessions.delete(oldest)
            const stale = store.message[oldest] ?? []
            setStore(
              produce((draft) => {
                for (const message of stale) delete draft.part[message.id]
                delete draft.message[oldest]
                delete draft.todo[oldest]
                delete draft.session_diff[oldest]
              }),
            )
          }
        },
      },
      bootstrap,
    }
    return result
  },
})
