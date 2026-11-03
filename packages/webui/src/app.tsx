import { createMemo, createResource, createSignal, onCleanup } from "solid-js"
import { Shell } from "./shell/Shell"
import { Brand } from "./shell/Brand"
import { Rail } from "./screens/rail/Rail"
import { Home } from "./screens/home/Home"
import { projectRail } from "./domain/rail"
import { createSession, fetchRail } from "./transport/rail"

/**
 * Le point de composition — la coquille reçoit deux zones remplies : le rail et le contenu.
 *
 * **Ce qui a changé le 2026-11-03** : le rail n'est plus nourri par une liste vide. Il lit le
 * serveur (`/session`, `/project`) et projette la réponse dans `domain/rail.ts`. Un échec de lecture
 * s'affiche dans le rail avec un bouton de reprise, il ne se perd pas dans la console.
 *
 * Trois responsabilités, et elles sont toutes du niveau de la coque (ADR-014) :
 *  - **charger** — `createResource` + un `AbortController` remplacé à chaque reprise, annulé au
 *    démontage : pas de requête orpheline, pas de réponse tardive qui écrase une plus récente ;
 *  - **sélectionner** — la session active et son projet vivent ici, parce que deux écrans les
 *    regarderont un jour (le rail les marque, le fil les affiche) ;
 *  - **agir** — créer une session est une **écriture** sur le serveur : elle part d'un clic, jamais
 *    d'un effet de bord.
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

  const [payload, { refetch }] = createResource(load)
  const [activeSessionId, setActiveSessionId] = createSignal<string>()
  const [activeProjectId, setActiveProjectId] = createSignal<string>()
  const [failure, setFailure] = createSignal<string>()

  const groups = createMemo(() => projectRail(payload()?.sessions ?? [], payload()?.projects ?? []))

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

  /** Sélectionner une session sélectionne aussi son projet : le rail déplie celui de l'actif. */
  const select = (sessionId: string) => {
    setActiveSessionId(sessionId)
    const owner = groups().find((group) => group.sessions.some((session) => session.id === sessionId))
    setActiveProjectId(owner?.id)
  }

  const start = async () => {
    setFailure()
    try {
      const session = await createSession({ title: "New session" })
      select(session.id)
      await refetch()
    } catch (cause) {
      // Une écriture qui échoue doit se voir : c'est le seul cas où l'erreur remplace la liste.
      const detail = cause instanceof Error ? cause.message : String(cause)
      setFailure(`Could not create a session — ${detail}`)
    }
  }

  return (
    <Shell
      rail={
        <Rail
          identity={
            <div class="rail-brand">
              <div class="rail-brand-row">
                <Brand size={24} />
              </div>
              <span class="rail-version">v2</span>
            </div>
          }
          groups={groups()}
          state={state()}
          error={message()}
          account="local"
          activeProjectId={activeProjectId()}
          activeSessionId={activeSessionId()}
          onNewSession={start}
          onSelectSession={select}
          onToggleProject={() => {}}
          onShowMore={() => {}}
          onSettings={() => {}}
          onRetry={() => {
            setFailure()
            void refetch()
          }}
        />
      }
    >
      <Home onNewSession={start} onOpenFolder={() => {}} />
    </Shell>
  )
}
