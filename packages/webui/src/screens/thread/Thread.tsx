import { For, Show, createEffect, createMemo, createResource, createSignal, on, onCleanup, onMount } from "solid-js"
import { threadTurns, turnsEqual } from "../../domain/thread"
import type { ChatState } from "../../domain/stream"
import { abortSession, listStreamMessages, sendPrompt } from "../../transport/session"
import { listFileNodes } from "../../transport/files"
import { listAgents, type AgentSummary } from "../../transport/agents"
import { listCommands } from "../../transport/commands"
import { listProviders } from "../../transport/providers"
import { messageParts } from "../../domain/attachments"
import { rejectQuestion, replyPermission, replyQuestion } from "../../transport/interactions"
import { createThreadClock, nearBottomAt, scrollBodyToEnd } from "./runtime"
import { trackSession } from "./session"
import { chatState, hydrateChat, patchChat } from "../../shell/live"
import { Composer, type StartPayload } from "../../ui/composer/Composer"
import { PermissionCard } from "./parts/PermissionCard"
import { QuestionCard } from "./parts/QuestionCard"
import { ThreadEmpty } from "./parts/ThreadEmpty"
import { ThreadHead } from "./parts/ThreadHead"
import { ThreadLoading } from "./parts/ThreadLoading"
import { Turn } from "./parts/Turn"
import { ThreadGrip } from "./parts/ThreadGrip"
import { TodoStrip } from "./parts/TodoStrip"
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
  // Faux au montage sauf si le cache porte des messages : « pas encore chargé » ≠ « session vide ».
  const [ready, setReady] = createSignal(state().order.length > 0)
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

  const ordered = (current: ChatState) =>
    current.order.flatMap((id) => (current.messages[id] ? [current.messages[id]] : []))

  // Horloge des durées et suivi du bas : `runtime.ts` (le temps et le défilement, hors du composant).
  const clock = createThreadClock(state)

  // Projection sans horloge (2026-11-08) : `clock()` ici changeait `elapsedMs` chaque seconde, donc
  // `turnsEqual` → `false` et `<For>` remontait les 735 tours (clignotement). L'heure passe par `now`.
  const turns = createMemo(
    () => threadTurns(Object.values(state().messages).length ? ordered(state()) : []),
    undefined,
    { equals: turnsEqual },
  )

  const nearBottom = () => nearBottomAt(body)
  const scrollToEnd = () => scrollBodyToEnd(body)

  /**
   * Réactif à l'identifiant, **sans démontage** (2026-11-07, 2ᵉ passe). Un `<Show keyed>` corrigeait la
   * session figée mais détruisait le contenu : `turns: 48 → 0 → 4`, d'où le clignotement.
   */
  createEffect(
    on(
      () => props.sessionId,
      (id) => {
        // Cache chaud : affichage immédiat. Cache froid : on **garde le contenu précédent** et on
        // signale le chargement — écraser par un cache vide faisait retomber le fil à zéro tour.
        const cached = chatState(id)
        if (cached.order.length > 0) {
          setState(cached)
          setReady(true)
        } else {
          setReady(false)
        }
        setFailure()

        onCleanup(
          trackSession(id, {
    // `subscribeChat` notifie immédiatement à l'abonnement : pour une session froide c'est un état vide
    // qui écraserait le contenu affiché (`turns: 8 → 0`, mesuré). On l'ignore jusqu'à l'hydratation.
    onState: (n) => (n.order.length === 0 && state().order.length > 0 ? undefined : setState(n)),
            follow: nearBottom,
            scrollToEnd,
            onReady: () => setReady(true),
            onFailure: (reason) => setFailure(reason),
          }),
        )
      },
    ),
  )

  // Les agents ne dépendent pas de la session : une seule lecture pour la vie de l'écran.
  onMount(() => {
    void listAgents()
      .then(setAgents)
      .catch(() => setAgents([]))
  })

  /** `mode` : `queue` (le serveur parque l'invite) ou `steer` (elle entre dans le tour en cours).
   *  Le drapeau voyage sur la partie texte (`metadata.steer`), c'est ce que lit le run. */
  const send = async (payload: StartPayload, mode?: "queue" | "steer"): Promise<void> => {
    setFailure()
    try {
      await sendPrompt(props.sessionId, messageParts(payload.text, payload.attachments, { steer: mode === "steer" }), {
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
        sessionId={props.sessionId}
        title={props.title}
        status={state().status}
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

        {/* Le chargement se signale même quand du contenu précédent reste affiché : sinon une session
            froide montrerait les messages de la précédente sans le dire. */}
        <Show when={!ready() && !failure()}>
          <ThreadLoading />
        </Show>

        <Show when={ready() && turns().length === 0 && !failure()}>
          <ThreadEmpty />
        </Show>

        <For each={turns()}>{(turn) => <Turn turn={turn} now={clock} />}</For>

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

      <TodoStrip sessionId={props.sessionId} />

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

/** Le texte d'une erreur, quelle que soit sa forme côté transport. */
function message(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause)
}
