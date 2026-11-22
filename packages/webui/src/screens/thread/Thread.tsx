import { Show, createMemo, createResource, createSignal, onCleanup, onMount } from "solid-js"
import type { ChatState } from "../../domain/stream"
import { listStreamMessages } from "../../transport/session"
import { listFileNodes } from "../../transport/files"
import { listAgents, type AgentSummary } from "../../transport/agents"
import { listCommands } from "../../transport/commands"
import { listProviders } from "../../transport/providers"
import { bindThreadKeys, createThreadClock, createTurns, lastSessionSeed, nearBottomAt, promptTexts, scrollBodyToEnd } from "./runtime"
import { chatState, hydrateChat, patchChat } from "../../shell/live"
import { Composer, type StartPayload } from "../../ui/composer/Composer"
import { threadResume, threadSender } from "./sending"
import { Logs } from "../logs/Logs"
import { ThreadBody } from "./parts/ThreadBody"
import { ThreadHead } from "./parts/ThreadHead"
import { ThreadLive } from "./parts/ThreadLive"
import { SubagentsPanel } from "./parts/SubagentsPanel"
import { SubagentMap } from "./parts/SubagentMap"
import { ThreadCrumb } from "./parts/ThreadCrumb"
import { ThreadGrip } from "./parts/ThreadGrip"
import { TodoStrip } from "./parts/TodoStrip"
import { useThreadWidth } from "./width"
import { createAgentsState } from "./agents-state"
import { threadAnswers } from "./answers"
import { createThreadActivity } from "./activity"
import { nextView, type ThreadView } from "./views"
import { createSubagentNav } from "./display"
import { trackShownSession } from "./attach"

/**
 * `Thread` — le fil d'une session, **en direct** (ADR-016).
 *
 * Ce que l'écran possède : l'accrochage à l'état vivant, la lecture initiale de l'historique, l'envoi,
 * l'arrêt, la reprise, la résolution des contrôles, et — depuis D-0027 — la **session affichée** quand
 * l'utilisateur ouvre un sous-agent. Ce qu'il ne possède pas : la connexion (elle appartient à la
 * coquille, `shell/live.ts`), la forme des événements (`domain/stream.ts`), ni ce qui s'affiche
 * (`domain/thread.ts`).
 *
 * Quatre comportements qui font la différence entre « ça marche » et « c'est maniable » :
 *  - **le défilement suit le fil** tant qu'on est en bas ; remonté, on n'est pas arraché à sa lecture ;
 *  - **un échec d'envoi ne vide pas la saisie** (`Composer` ne l'efface qu'après un `true`) ;
 *  - **la décision de permission sort du fil** vers le tiroir droit (`shell/PermissionDrawer`, ADR-017 §H L3) ;
 *  - **la reprise est une frontière dans le fil** (ADR-017 §H L4b) : rien n'est annoncé avant la réponse.
 * **Un seul fil, tous les agents** (D-0027). Ouvrir un sous-agent ne monte pas un second chat : la
 * session affichée change (`shown`), tout le reste — compositeur, contrôles, envoi, arrêt — la suit ;
 * le retour retrouve l'état du store et son défilement, sans relecture REST.
 */
export function Thread(props: {
  sessionId: string
  title?: string
  onBack: () => void
  onActivity?: (active: boolean) => void
}) {
  /**
   * L'état des sous-agents vit **ici** et non dans la feuille : le bouton est dans l'en-tête, la
   * feuille sur le bord droit, et les deux doivent lire la même chose. La racine reste la session qui
   * orchestre — la liste ne se rétrécit pas quand on en ouvre un.
   */
  const subagents = createAgentsState(() => props.sessionId)

  /** La session affichée : la racine, ou un sous-agent ouvert depuis la feuille (`display.ts`). */
  const nav = createSubagentNav({
    rootId: () => props.sessionId,
    nodes: subagents.nodes,
    rootTitle: () => props.title,
  })
  const shown = nav.shown

  const [state, setState] = createSignal<ChatState>(chatState(shown()))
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
  const sessionSeed = createMemo(() => lastSessionSeed(state()))

  const nearBottom = () => nearBottomAt(body)
  const scrollToEnd = () => scrollBodyToEnd(body)

  /** L'accrochage de la session affichée, son chargement conditionnel et son défilement (`attach.ts`). */
  trackShownSession({ shown, body: () => body, state, setState, setReady, setFailure, nearBottom, scrollToEnd, remember: nav.remember, recall: nav.recall, setRestore: nav.setRestore })

  // Les agents ne dépendent pas de la session : une seule lecture pour la vie de l'écran.
  onMount(() => {
    void listAgents()
      .then(setAgents)
      .catch(() => setAgents([]))
    onCleanup(bindThreadKeys(() => body))
  })

  const { activity, busy } = createThreadActivity(shown, () => state().status, props.onActivity)

  /** Écrire, arrêter et reprendre vivent dans `sending.ts` ; l'écran ne garde que le chemin de l'échec. */
  const sender = threadSender({
    sessionId: shown,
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
  const answers = threadAnswers(shown, (cause: unknown) => setFailure(sender.reason(cause)))

  /**
   * La frontière de reprise : un arrêt garde la sortie partielle, un retour arrière marque les tours.
   * La séquence des gestes appartient à `threadResume` ; l'écran lui prête l'état et le patch.
   */
  const resume = threadResume({
    sessionId: shown,
    state,
    turns,
    patch: (change) => patchChat(shown(), change),
    fail: setFailure,
    /** Le geste de reprise passe par le même chemin qu'un envoi, sans pièce jointe. */
    send: (text) => send({ text, attachments: [] }),
  })

  return (
    <div
      class="thread"
      data-session={shown()}
      classList={{ "is-agents-open": subagents.open() }}
      style={Object.assign({}, threadWidth.style(), { "--agents-width": `${subagents.width()}px` })}
    >
      <ThreadHead
        sessionId={shown()}
        title={nav.crumb()?.child ?? props.title}
        onBack={() => props.onBack()}
        view={view()}
        onView={(next) => setView(nextView(view(), next))}
        onRefresh={() => {
          void listStreamMessages(shown())
            .then((history) => hydrateChat(shown(), history))
            .catch((cause: unknown) => setFailure(`Could not load this session — ${sender.reason(cause)}`))
        }}
        agents={{ count: subagents.count(), open: subagents.open(), onToggle: subagents.toggle }}
      />

      <Show when={nav.crumb()}>
        {(entry) => <ThreadCrumb parent={entry().parent} child={entry().child} onBack={nav.backToParent} />}
      </Show>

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
          restore={nav.restore()}
        />

        {/* Aucun panneau d'audit au repos : la vue n'existe que lorsqu'elle est choisie. La source est
            la projection du fil, donc l'audit est celui de **cette** session (D-0025). */}
        <Show when={view() === "logs"}>
          <Logs turns={turns()} />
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

      <SubagentsPanel
        state={subagents}
        current={shown()}
        onOpen={nav.openSession}
        map={() => <SubagentMap rows={nav.rows()} current={shown()} onOpen={nav.openSession} />}
      />
      <TodoStrip sessionId={shown()} />
      <ThreadLive live={{ status: state().status, working: busy(), retry: state().retry }} />

      <Composer
        variant="chat"
        sessionId={shown()}
        sessionSeed={sessionSeed()}
        busy={busy()}
        sendBlocked={shown() !== props.sessionId && busy()}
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
