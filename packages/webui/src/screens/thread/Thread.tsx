import { For, Show, createResource, createSignal, onCleanup, onMount } from "solid-js"
import { threadTurns } from "../../domain/thread"
import type { ChatState } from "../../domain/stream"
import { abortSession, listStreamMessages, sendPrompt } from "../../transport/session"
import { listFileNodes } from "../../transport/files"
import { listAgents, type AgentSummary } from "../../transport/agents"
import { listCommands } from "../../transport/commands"
import { listProviders } from "../../transport/providers"
import { messageParts } from "../../domain/attachments"
import { listPermissions, listQuestions, rejectQuestion, replyPermission, replyQuestion } from "../../transport/interactions"
import { chatState, hydrateChat, patchChat, subscribeChat } from "../../shell/live"
import { Composer, type StartPayload } from "../../ui/composer/Composer"
import { threadCopy } from "./model"
import { PermissionCard } from "./parts/PermissionCard"
import { QuestionCard } from "./parts/QuestionCard"
import { ThreadEmpty } from "./parts/ThreadEmpty"
import { ThreadHead } from "./parts/ThreadHead"
import { Turn } from "./parts/Turn"
import { ThreadGrip } from "./parts/ThreadGrip"
import { useThreadWidth } from "./width"

/**
 * `Thread` — le fil d'une session, **en direct** (ADR-016).
 *
 * Ce que l'écran possède : l'accrochage à l'état vivant, la lecture initiale de l'historique, l'envoi,
 * l'arrêt, et la résolution des contrôles. Ce qu'il ne possède pas : la connexion (elle appartient à
 * la coquille, `shell/live.ts`), la forme des événements (`domain/stream.ts`), ni ce qui s'affiche
 * (`domain/thread.ts`).
 *
 * Trois comportements qui font la différence entre « ça marche » et « c'est maniable » :
 *  - **le défilement suit le fil** tant qu'on est en bas ; si l'utilisateur est remonté lire, on ne
 *    l'arrache pas à sa lecture — c'est la règle qu'un fil qui saute en permanence rend impossible ;
 *  - **un échec d'envoi ne vide pas la saisie** (`Composer` ne l'efface qu'après un `true`) ;
 *  - **les contrôles de l'agent sont dans le flux**, après le dernier tour : question et permission
 *    s'affichent là où le regard est déjà, et disparaissent quand le serveur confirme la réponse.
 */
export function Thread(props: { sessionId: string; title?: string; onBack: () => void }) {
  const [state, setState] = createSignal<ChatState>(chatState(props.sessionId))
  const [agents, setAgents] = createSignal<AgentSummary[]>([])
  // Le compositeur partage avec l accueil charge ses listes : commandes (/), entrees du dossier (@),
  // fournisseurs connectes (modele). Sans elles il serait complet de forme et vide de contenu.
  const [commands] = createResource(() => listCommands())
  const [folders] = createResource(() => listFileNodes("."))
  const [providers] = createResource(() => listProviders())

  const [failure, setFailure] = createSignal<string>()
  /**
   * Le chargement initial est **distinct** d'une session vide (correctif du 2026-11-07).
   *
   * Au changement de session, le fil est remonté (voir `Show keyed` dans `app.tsx`) et son état part
   * vide : `.thread-empty` s'affichait donc pendant la seconde que met `listStreamMessages`, puis le
   * contenu arrivait. Mesuré : `turns=0` + état vide à t=17 ms, 48 tours à t=1045 ms. L'utilisateur
   * lisait « cette session est vide » sur une session qui ne l'était pas.
   *
   * `ready` vaut vrai d'emblée quand le cache de session contient déjà des messages — revenir sur une
   * session déjà vue ne doit pas afficher de chargement.
   */
  const [ready, setReady] = createSignal(state().order.length > 0)
  const copy = threadCopy()
  let body: HTMLDivElement | undefined

  /**
   * La largeur de lecture : réglable au glissement, bornée à la place disponible, retenue d'une visite à
   * l'autre. La mécanique vit dans `width.ts` — ce fichier dépassait le plafond de 250 lignes, et un
   * réglage de largeur n'a rien à voir avec le rendu d'un message.
   */
  // La borne est la place que le fil laisse à son corps — pas la largeur du corps lui-même, qui est
  // justement ce qu'on règle (une borne sur soi-même ne laisse aucune marge de manœuvre).
  // La borne est la place que le fil laisse à son bloc : `body.parentElement` est le cadre (dont la
  // largeur est justement ce qu'on règle — s'y borner interdisait de s'agrandir), son parent est le fil.
  const threadWidth = useThreadWidth(
    () => body?.parentElement?.parentElement?.clientWidth ?? window.innerWidth,
  )

  const turns = () => threadTurns(Object.values(state().messages).length ? ordered(state()) : [])
  const ordered = (current: ChatState) =>
    current.order.flatMap((id) => (current.messages[id] ? [current.messages[id]] : []))

  const nearBottom = () => {
    if (!body) return true
    return body.scrollHeight - body.scrollTop - body.clientHeight < 160
  }

  const scrollToEnd = () => queueMicrotask(() => body?.scrollTo({ top: body.scrollHeight }))

  onMount(() => {
    const stop = subscribeChat(props.sessionId, (next) => {
      const follow = nearBottom()
      setState(next)
      if (follow) scrollToEnd()
    })
    onCleanup(stop)

    void listStreamMessages(props.sessionId)
      .then((history) => hydrateChat(props.sessionId, history))
      .catch((cause: unknown) => setFailure(`Could not load this session — ${message(cause)}`))
      // Quoi qu'il arrive, le chargement est fini : sinon un échec laisserait « Loading… » à vie.
      .finally(() => setReady(true))

    /**
     * Les contrôles **déjà en attente** au chargement. Le flux ne rejoue pas le passé : sans ces deux
     * lectures, une page ouverte sur un agent bloqué n'afficherait rien — le même défaut que celui
     * corrigé pour le fil, et la même raison de le corriger ici.
     */
    void Promise.all([listPermissions(), listQuestions()])
      .then(([permissions, questions]) => {
        patchChat(props.sessionId, (current) => ({
          ...current,
          permissions: merge(current.permissions, permissions),
          questions: merge(current.questions, questions),
        }))
      })
      .catch(() => undefined)

    void listAgents()
      .then(setAgents)
      .catch(() => setAgents([]))
  })

  /** Le compositeur partage remet son contenu complet : texte, pieces jointes, agent et modele. */
  const send = async (payload: StartPayload): Promise<void> => {
    setFailure()
    try {
      await sendPrompt(props.sessionId, messageParts(payload.text, payload.attachments), {
        agent: payload.agent,
        model: payload.model,
      })
      scrollToEnd()
    } catch (cause) {
      setFailure(`Could not send — ${message(cause)}`)
    }
  }


  const stop = () => {
    void abortSession(props.sessionId).catch((cause: unknown) => setFailure(`Could not stop — ${message(cause)}`))
  }

  const resolvePermission = (id: string, reply: "once" | "always" | "reject") => {
    // Résolution **optimiste** : la carte disparaît tout de suite, et le flux la retirerait de toute
    // façon. Un bouton qui reste actif pendant l'aller-retour invite à cliquer deux fois.
    patchChat(props.sessionId, (current) => ({ ...current, permissions: current.permissions.filter((entry) => entry.id !== id) }))
    void replyPermission(id, reply).catch((cause: unknown) => setFailure(`Could not answer — ${message(cause)}`))
  }

  const answerQuestion = (id: string, answers: string[][]) => {
    patchChat(props.sessionId, (current) => ({ ...current, questions: current.questions.filter((entry) => entry.id !== id) }))
    void replyQuestion(id, answers).catch((cause: unknown) => setFailure(`Could not answer — ${message(cause)}`))
  }

  const dismissQuestion = (id: string) => {
    patchChat(props.sessionId, (current) => ({ ...current, questions: current.questions.filter((entry) => entry.id !== id) }))
    void rejectQuestion(id).catch((cause: unknown) => setFailure(`Could not dismiss — ${message(cause)}`))
  }

  const busy = () => state().status !== "idle" || turns().some((turn) => turn.streaming)

  return (
    <div class="thread" style={threadWidth.style()}>
      <ThreadHead
        title={props.title}
        status={state().status}
        connected={state().connected}
        retry={state().retry}
        onBack={() => props.onBack()}
        onRefresh={() => {
          void listStreamMessages(props.sessionId)
            .then((history) => hydrateChat(props.sessionId, history))
            .catch((cause: unknown) => setFailure(`Could not load this session — ${message(cause)}`))
        }}
      />

      <div class="thread-stage">
        <div class="thread-body" ref={body}>
        <Show when={failure()}>
          <p class="thread-error">{failure()}</p>
        </Show>

        {/* Chargement initial : une ligne discrète, jamais l'état vide — « rien ici » et « pas encore
            chargé » ne veulent pas dire la même chose. */}
        <Show when={!ready() && turns().length === 0 && !failure()}>
          <p class="thread-note">{copy.loadingSession}</p>
        </Show>

        <Show when={ready() && turns().length === 0 && !failure()}>
          <ThreadEmpty />
        </Show>

        <For each={turns()}>{(turn) => <Turn turn={turn} />}</For>

        <For each={state().questions}>
          {(request) => (
            <QuestionCard request={request} onReply={answerQuestion} onReject={dismissQuestion} />
          )}
        </For>

        <For each={state().permissions}>
          {(request) => <PermissionCard request={request} onReply={resolvePermission} />}
        </For>

      </div>

      {/* Les poignées vivent **hors** du corps : dans le corps défilant, elles défilaient avec le
          contenu et n'étaient atteignables qu'en haut du fil (`rect.top` mesuré à -3574). */}
      <ThreadGrip
        side="left"
        dragging={threadWidth.dragging()}
        onDrag={(event, side) => threadWidth.startResize(event, side, body)}
        onReset={threadWidth.reset}
        onNudge={(side, direction) => threadWidth.nudge(side, direction, body)}
      />
      <ThreadGrip
        side="right"
        dragging={threadWidth.dragging()}
        onDrag={(event, side) => threadWidth.startResize(event, side, body)}
        onReset={threadWidth.reset}
        onNudge={(side, direction) => threadWidth.nudge(side, direction, body)}
      />
      </div>

      <Composer
        variant="chat"
        busy={busy()}
        agents={agents()}
        providers={providers()}
        providersLoading={providers.loading}
        commands={commands() ?? []}
        folders={folders() ?? []}
        workspaces={[]}
        onScope={() => {}}
        onSend={send}
        onStop={stop}
      />
    </div>
  )
}

function message(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause)
}

/** Fusionne les contrôles lus par REST dans ceux déjà arrivés par le flux, sans doublon. */
function merge<T extends { id: string }>(current: T[], incoming: T[]): T[] {
  const known = new Set(current.map((entry) => entry.id))
  const added = incoming.filter((entry) => !known.has(entry.id))
  return added.length === 0 ? current : [...current, ...added]
}
