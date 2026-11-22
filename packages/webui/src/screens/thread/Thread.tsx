import { Show, createEffect, createMemo, createResource, createSignal, on, onCleanup, onMount } from "solid-js"
import type { ChatState } from "../../domain/stream"
import { listStreamMessages } from "../../transport/session"
import { listFileNodes } from "../../transport/files"
import { listAgents, type AgentSummary } from "../../transport/agents"
import { listCommands } from "../../transport/commands"
import { listProviders } from "../../transport/providers"
import { bindThreadKeys, createThreadClock, createTurns, nearBottomAt, orderedMessages, promptTexts, scrollBodyToEnd } from "./runtime"
import { trackSession } from "./session"
import { chatState, hydrateChat, patchChat } from "../../shell/live"
import { Composer, type StartPayload } from "../../ui/composer/Composer"
import { threadResume, threadSender } from "./sending"
import { Logs } from "../logs/Logs"
import type { LogInput } from "../logs/model"
import { ThreadBody } from "./parts/ThreadBody"
import { ThreadHead } from "./parts/ThreadHead"
import { ThreadLive } from "./parts/ThreadLive"
import { AgentsPanel } from "./parts/AgentsPanel"
import { ThreadGrip } from "./parts/ThreadGrip"
import { TodoStrip } from "./parts/TodoStrip"
import { useThreadWidth } from "./width"
import { createAgentsState } from "./agents-state"
import { threadAnswers } from "./answers"
import { createThreadActivity } from "./activity"
import { nextView, type ThreadView } from "./views"

/**
 * `Thread` — le fil d'une session, **en direct** (ADR-016).
 *
 * Ce que l'écran possède : l'accrochage à l'état vivant, la lecture initiale de l'historique, l'envoi,
 * l'arrêt, la reprise, et la résolution des contrôles. Ce qu'il ne possède pas : la connexion (elle
 * appartient à la coquille, `shell/live.ts`), la forme des événements (`domain/stream.ts`), ni ce qui
 * s'affiche (`domain/thread.ts`).
 *
 * Quatre comportements qui font la différence entre « ça marche » et « c'est maniable » :
 *  - **le défilement suit le fil** tant qu'on est en bas ; si l'utilisateur est remonté lire, on ne
 *    l'arrache pas à sa lecture ;
 *  - **un échec d'envoi ne vide pas la saisie** (`Composer` ne l'efface qu'après un `true`) ;
 *  - **la décision de permission sort du fil** : elle passe au tiroir droit (`shell/PermissionDrawer`),
 *    qui ne se ferme pas tant qu'elle est en attente (ADR-017 §H L3) ;
 *  - **la reprise est une frontière dans le fil** (ADR-017 §H L4b) : la sortie partielle reste, un
 *    retour arrière marque ses tours sans en retirer aucun, et rien n'est annoncé avant la réponse.
 */
export function Thread(props: {
  sessionId: string
  title?: string
  onBack: () => void
  onActivity?: (active: boolean) => void
  /** Le journal borné des événements reçus, possédé par la coque : le fil le passe à `Logs`. */
  events?: readonly LogInput[]
}) {
  const [state, setState] = createSignal<ChatState>(chatState(props.sessionId))
  const [agents, setAgents] = createSignal<AgentSummary[]>([])
  // Le compositeur charge ses listes comme l'accueil : commandes, entrées du dossier, fournisseurs.
  const [commands] = createResource(() => listCommands())
  const [folders] = createResource(() => listFileNodes("."))
  const [providers] = createResource(() => listProviders())

  const [failure, setFailure] = createSignal<string>()
  // Faux au montage sauf si le cache porte des messages : « pas encore chargé » ≠ « session vide ».
  const [ready, setReady] = createSignal(state().order.length > 0)
  let body: HTMLDivElement | undefined

  /** La vue du panneau principal (ADR-017 §H L2) : un état d'écran, pas une route. */
  const [view, setView] = createSignal<ThreadView>("conversation")

  // La borne est la place que le fil laisse à son bloc : `body.parentElement` est le cadre (dont la
  // largeur est ce qu'on règle — s'y borner interdisait de s'agrandir), son parent est le fil.
  const threadWidth = useThreadWidth(
    () => body?.parentElement?.parentElement?.clientWidth ?? window.innerWidth,
  )

  // Horloge des durées et suivi du bas : `runtime.ts` (le temps et le défilement, hors du composant).
  const clock = createThreadClock(state)

  // Projection avec partage de structure : seul le tour qui bouge est recréé (voir `runtime.ts`).
  const turns = createTurns(state)

  /** Ce que cette session a réellement employé au dernier message (agent, modèle, variante). */
  const sessionSeed = createMemo(() => {
    const last = orderedMessages(state()).filter((entry) => entry.role === "user").at(-1)
    return last ? { agent: last.agent, model: last.model, variant: last.model?.variant } : undefined
  })

  const nearBottom = () => nearBottomAt(body)

  /**
   * L'état des sous-agents vit **ici** et non dans le panneau : le bouton est dans l'en-tête, le
   * panneau sur le bord droit, et les deux doivent lire la même chose.
   */
  const subagents = createAgentsState(() => props.sessionId)
  const scrollToEnd = () => scrollBodyToEnd(body)

  /** Réactif à l'identifiant, **sans démontage** : un `<Show keyed>` détruisait le contenu (`turns: 48 → 0`). */
  createEffect(
    on(
      () => props.sessionId,
      (id) => {
        // L'état est **toujours** celui de la session affichée : le poser seulement si le cache était
        // chaud faisait hériter une session froide de l'état de la précédente (correctif du 2026-11-11).
        const cached = chatState(id)
        setState(cached)
        setReady(cached.order.length > 0)
        setFailure()

        onCleanup(
          trackSession(id, {
            // `subscribeChat` notifie immédiatement : un état vide écraserait le contenu affiché
            // (`turns: 8 → 0`, mesuré). On l'ignore jusqu'à l'hydratation.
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
    onCleanup(bindThreadKeys(() => body))
  })

  const { activity, busy } = createThreadActivity(() => props.sessionId, () => state().status, props.onActivity)

  /** Écrire, arrêter et reprendre vivent dans `sending.ts` ; l'écran ne garde que le chemin de l'échec. */
  const sender = threadSender({
    sessionId: props.sessionId,
    fail: setFailure,
    scrollToEnd,
    run: (work) => activity.run(work),
    /** Après un arrêt réussi seulement : c'est le dernier message assistant qui a été coupé. */
    stopped: () => resume.interrupted(),
  })

  const send = (payload: StartPayload, mode?: "queue" | "steer"): Promise<void> => {
    setFailure()
    // Un prompt rend la parole : la frontière d'interruption n'a plus lieu d'être.
    resume.settled()
    return sender.send(payload, mode).catch((cause: unknown) => {
      setFailure(`Could not send — ${sender.reason(cause)}`)
    })
  }

  // Les contrôles du fil (permission, question) sont sortis dans `answers.ts`.
  const answers = threadAnswers(props.sessionId, (cause: unknown) => setFailure(sender.reason(cause)))

  /**
   * La frontière de reprise : un arrêt garde la sortie partielle, un retour arrière marque les tours.
   * La séquence des gestes appartient à `threadResume` ; l'écran lui prête l'état et le patch.
   */
  const resume = threadResume({
    sessionId: props.sessionId,
    state,
    turns,
    patch: (change) => patchChat(props.sessionId, change),
    fail: setFailure,
    /** Le geste de reprise passe par le même chemin qu'un envoi, sans pièce jointe. */
    send: (text) => send({ text, attachments: [] }),
  })

  return (
    <div class="thread" classList={{ "is-agents-open": subagents.open() }} style={threadWidth.style()}>
      <ThreadHead
        sessionId={props.sessionId}
        title={props.title}
        onBack={() => props.onBack()}
        view={view()}
        onView={(next) => setView(nextView(view(), next))}
        onRefresh={() => {
          void listStreamMessages(props.sessionId)
            .then((history) => hydrateChat(props.sessionId, history))
            .catch((cause: unknown) => setFailure(`Could not load this session — ${sender.reason(cause)}`))
        }}
        agents={{ count: subagents.count(), open: subagents.open(), onToggle: subagents.toggle }}
      />

      <div class="thread-stage">
        {/* Le corps reste **monté** sous `Logs` : masqué, il garde son état et son défilement. */}
        <ThreadBody
          hidden={view() !== "conversation"}
          onRef={(element) => {
            body = element
          }}
          failure={failure()}
          ready={ready()}
          turns={turns()}
          now={clock}
          sessionRunning={busy()}
          status={state().status}
          body={() => body}
          questions={state().questions}
          onAnswer={answers.answer}
          onDismiss={answers.dismiss}
          resume={resume}
          interruptedAt={state().interruptedAt}
        />

        {/* Aucun panneau de journal au repos : la vue n'existe que lorsqu'elle est choisie. */}
        <Show when={view() === "logs"}>
          <Logs entries={props.events ?? []} />
        </Show>

      {/* Les poignées vivent **hors** du corps : dans le corps défilant, elles n'étaient atteignables
          qu'en haut du fil (`rect.top` mesuré à -3574). */}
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

      <AgentsPanel state={subagents} />
      <TodoStrip sessionId={props.sessionId} />
      <ThreadLive live={{ status: state().status, working: busy(), retry: state().retry }} />

      <Composer
        variant="chat"
        sessionId={props.sessionId}
        sessionSeed={sessionSeed()}
        busy={busy()}
        agents={agents()}
        providers={providers()}
        providersLoading={providers.loading}
        commands={commands() ?? []}
        folders={folders() ?? []}
        workspaces={[]}
        onScope={() => {}}
        onSend={send}
        onStop={sender.stop}
        history={promptTexts(turns())}
      />
    </div>
  )
}
