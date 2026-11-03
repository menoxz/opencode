import { Show, createEffect, createMemo, createResource, createSignal, onCleanup, onMount } from "solid-js"
import { Shell } from "./shell/Shell"
import { Brand } from "./shell/Brand"
import { AppOverlays } from "./shell/AppOverlays"
import { Rail } from "./screens/rail/Rail"
import { Home } from "./screens/home/Home"
import { Thread } from "./screens/thread/Thread"
import { projectRail } from "./domain/rail"
import { formatRoute, parseRoute, type Route } from "./domain/route"
import { patchRailState, readRailState } from "./screens/rail/persist"
import { isInside } from "./transport/folder"
import { fetchRail } from "./transport/rail"
import { fetchBusySessionIds } from "./transport/session"
import { fetchServerInfo } from "./transport/system"
import { createRailActions } from "./screens/rail/actions"

/**
 * Le point de composition — la coque porte deux zones, et trois responsabilités.
 *
 * **Charger** : `createResource` + un `AbortController` remplacé à chaque reprise et annulé au
 * démontage, pour qu'aucune réponse tardive n'écrase une plus récente.
 *
 * **Router** : le fragment (`#/s/<id>`) est la source de vérité de la session ouverte. Pas un signal
 * seul — sinon un lien ne s'ouvre pas et le bouton retour ne ramène nulle part. Sélectionner une
 * session **écrit** donc la route, et l'écouteur `hashchange` la relit.
 *
 * **Portée** : le dossier choisi filtre les sessions avant la projection. Le filtre vit ici et non
 * dans le rail, parce que deux zones (le rail et la feuille Server) l'affichent.
 */
export default function App() {
  let inflight: AbortController | undefined

  const load = async () => {
    inflight?.abort()
    const controller = new AbortController()
    inflight = controller
    return fetchRail(controller.signal)
  }
  onCleanup(() => inflight?.abort())

  const initialHash = typeof location === "undefined" ? undefined : location.hash
  const [route, setRoute] = createSignal<Route>(parseRoute(initialHash))
  const [payload, { refetch }] = createResource(load)
  /**
   * Les sessions occupées. Ressource **séparée** de la liste : si `/session/status` échoue, le rail
   * affiche ses sessions sans indicateur d'activité — il ne tombe pas en erreur pour un statut
   * manquant. Un ensemble vide est donc un cas normal.
   */
  const [busy, { refetch: refetchBusy }] = createResource(() => fetchBusySessionIds().catch(() => new Set<string>()))
  const [serverInfo] = createResource(() => fetchServerInfo())
  const [sheet, setSheet] = createSignal<"folder" | "server" | "settings">()
  /**
   * Le repli et la portée survivent au rechargement : ce sont des choix d'espace de travail, pas des
   * effets de session. `patchRailState` écrit **un** champ sans écraser les autres — le rail possède
   * les projets ouverts, la coque possède ces deux-là, et une écriture complète depuis l'un effacerait
   * le champ de l'autre.
   */
  const [railHidden, setRailHidden] = createSignal(readRailState().hidden)
  const [scope, setScope] = createSignal<string | undefined>(readRailState().scope)
  /**
   * Les dossiers archivés : des **clés** de dossier, pas des noms. La coque les possède parce que
   * deux surfaces les regardent — le rail, qui les retire, et les réglages, qui les restaurent.
   */
  const [archived, setArchived] = createSignal<string[]>(readRailState().archived)
  const [failure, setFailure] = createSignal<string>()
  /** Retour bref d'une action réussie (« Path copied ») : un échec va dans `failure`, un succès ici. */
  const [notice, setNotice] = createSignal<string>()
  /** `navigator.onLine` n'est qu'un indice ; il est complété par l'échec de chargement. */
  const [online, setOnline] = createSignal(typeof navigator === "undefined" ? true : navigator.onLine !== false)

  createEffect(() => {
      patchRailState({ hidden: railHidden(), scope: scope(), archived: archived() })
  })

  const go = (next: Route) => {
    setRoute(next)
    if (typeof location === "undefined") return
    const hash = formatRoute(next)
    if (location.hash !== hash) location.hash = hash
  }

  onMount(() => {
    const onHash = () => setRoute(parseRoute(location.hash))
    /**
     * `⌘B` replie le rail. Il double le chevron de l'en-tête : un raccourci sans bouton visible ne
     * s'apprend pas, un bouton sans raccourci se subit.
     */
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "b" || !(event.metaKey || event.ctrlKey)) return
      event.preventDefault()
      setRailHidden((value) => !value)
    }
    window.addEventListener("hashchange", onHash)
    window.addEventListener("keydown", onKey)
    /**
     * Hors ligne : deux sources, parce qu'aucune ne suffit. `navigator.onLine` sait que la machine a
     * perdu son réseau ; l'échec de chargement sait que le **serveur** ne répond plus alors que le
     * réseau est bon. L'état affiché est la réunion des deux (voir `offline()`).
     */
    const onOnline = () => setOnline(true)
    const onOffline = () => setOnline(false)
    window.addEventListener("online", onOnline)
    window.addEventListener("offline", onOffline)
    onCleanup(() => {
      window.removeEventListener("hashchange", onHash)
      window.removeEventListener("keydown", onKey)
      window.removeEventListener("online", onOnline)
      window.removeEventListener("offline", onOffline)
    })
  })

  const sessions = createMemo(() => payload()?.sessions ?? [])

  const groups = createMemo(() => {
    const root = scope()
    const scoped = root ? sessions().filter((session) => isInside(session.directory ?? "", root)) : sessions()
    return projectRail(scoped, payload()?.projects ?? [], busy() ?? new Set())
  })

  const activeSessionId = () => {
    const current = route()
    return current.name === "thread" ? current.sessionId : undefined
  }

  const activeProjectId = createMemo(() => {
    const id = activeSessionId()
    if (!id) return undefined
    return groups().find((group) => group.sessions.some((session) => session.id === id))?.id
  })

  const activeTitle = createMemo(() => {
    const id = activeSessionId()
    if (!id) return undefined
    for (const group of groups()) {
      const session = group.sessions.find((entry) => entry.id === id)
      if (session) return session.title
    }
    return undefined
  })

  const state = (): "loading" | "ready" | "error" => {
    if (failure()) return "error"
    if (payload.loading) return "loading"
    if (payload.error) return "error"
    return "ready"
  }

  const message = (): string | undefined => {
    const own = failure()
    if (own) return own
    const cause = payload.error
    if (!cause) return undefined
    return cause instanceof Error ? cause.message : String(cause)
  }

  /** Hors ligne = réseau perdu **ou** serveur injoignable. Distinct d'une erreur de lecture. */
  const offline = () => !online() || payload.error !== undefined

  /**
   * Les quatre écritures de la sidebar — créer, renommer, supprimer, copier — vivent dans
   * `screens/rail/actions.ts`. Même forme, même exigence : un échec se voit dans le rail, un succès se
   * dit une seconde. Les définir ici portait la composition à 281 lignes, au-dessus du plafond de 250.
   */
  const { start, rename, remove, copy } = createRailActions({
    refetch,
    refetchBusy: () => void refetchBusy(),
    openSession: (id) => go({ name: "thread", sessionId: id }),
    backHome: () => go({ name: "home" }),
    currentSessionId: activeSessionId,
    fail: (message) => setFailure(message),
    notify: (message) => setNotice(message),
  })

  return (
    <Shell
      railHidden={railHidden()}
      onShowRail={() => setRailHidden(false)}
      rail={
        <Rail
          identity={
            <div class="rail-brand">
              <div class="rail-brand-row">
                <Brand size={24} />
                <span class="rail-version">v2</span>
              </div>
            </div>
          }
          groups={groups()}
          state={state()}
          error={message()}
          activeProjectId={activeProjectId()}
          activeSessionId={activeSessionId()}
          scope={scope()}
          onClearScope={() => setScope()}
          onNewSession={start}
          onNewProject={() => setSheet("folder")}
          onOpenFolder={() => setSheet("folder")}
          onSelectSession={(id) => go({ name: "thread", sessionId: id })}
          onServer={() => setSheet("server")}
          onHide={() => setRailHidden(true)}
          onRename={(id, title) => void rename(id, title)}
          onDelete={(id) => void remove(id)}
          onCopy={(value, label) => void copy(value, label)}
          onScope={(path) => setScope(path)}
          archived={archived()}
          onArchive={(id) => setArchived((current) => (current.includes(id) ? current : [...current, id]))}
          onSettings={() => setSheet("settings")}
          offline={offline()}
          onRetry={() => {
            setFailure()
            void refetch()
          }}
        />
      }
      overlay={
        <AppOverlays
          notice={notice()}
          folder={{
            open: sheet() === "folder",
            start: serverInfo()?.worktree ?? "",
            scope: scope(),
            onClose: () => setSheet(),
            onUse: (path) => {
              setScope(path)
              setSheet()
            },
          }}
          server={{
            open: sheet() === "server",
            info: serverInfo(),
            loading: serverInfo.loading,
            sessions: payload()?.sessions.length ?? 0,
            projects: payload()?.projects.length ?? 0,
            scope: scope(),
            onClearScope: () => setScope(),
            onClose: () => setSheet(),
          }}
          settings={{
            open: sheet() === "settings",
            archived: archived().map((id) => {
              const group = groups().find((entry) => entry.id === id)
              return {
                id,
                name: group?.name ?? id.split("/").filter(Boolean).pop() ?? id,
                path: group?.path ?? "",
              }
            }),
            scope: scope(),
            onRestore: (id) => setArchived((current) => current.filter((entry) => entry !== id)),
            onClearScope: () => setScope(),
            onClose: () => setSheet(),
          }}
        />
      }
    >
      <Show
        when={activeSessionId()}
        fallback={<Home onNewSession={start} onOpenFolder={() => setSheet("folder")} />}
      >
        <Thread
          sessionId={activeSessionId() as string}
          title={activeTitle()}
          onBack={() => go({ name: "home" })}
        />
      </Show>
    </Shell>
  )
}
