import { Show, createEffect, createMemo, createResource, createSignal, onCleanup, onMount } from "solid-js"
import { listStreamMessages } from "../../transport/session"
import { listFileNodes } from "../../transport/files"
import { listAgents, type AgentSummary } from "../../transport/agents"
import { listCommands } from "../../transport/commands"
import { listProviders } from "../../transport/providers"
import { bindThreadKeys, createLiveFeed, lastSessionSeed, promptTexts } from "./runtime"
import { hydrateChat } from "../../shell/live"
import { Composer, type StartPayload } from "../../ui/composer/Composer"
import { Logs } from "../logs/Logs"
import { ThreadBody } from "./parts/ThreadBody"
import { ThreadHead } from "./parts/ThreadHead"
import { ThreadLive } from "./parts/ThreadLive"
import { SubagentsPanel } from "./parts/SubagentsPanel"
import { SubagentMap } from "./parts/SubagentMap"
import { mapAnchor } from "../../domain/subagents"
import { ThreadCrumb } from "./parts/ThreadCrumb"
import { ThreadGrip } from "./parts/ThreadGrip"
import { TodoStrip } from "./parts/TodoStrip"
import { useThreadWidth } from "./width"
import { createAgentsState } from "./agents-state"
import { createGroupsState } from "./groups-state"
import { nextView, type ThreadView } from "./views"
import { createSubagentNav } from "./display"
import { createThreadView } from "./view"

/**
 * `Thread` — le fil d'une session, **en direct** (ADR-016). Un seul fil, tous les agents (D-0027) :
 * ouvrir un sous-agent change la session affichée, pas le chat.
 */
export function Thread(props: {
  sessionId: string
  title?: string
  onBack: () => void
  onActivity?: (active: boolean) => void
}) {
  /**
   * L'état des sous-agents vit **ici** et non dans la feuille : le bouton est dans l'en-tête, la
   * feuille sur le bord droit, et les deux doivent lire la même chose. La liste est relue pendant que
   * la session travaille, même feuille fermée : c'est ce qui fait apparaître le bouton quand un enfant
   * naît dans un fil monté à zéro enfant (défaut QA).
   */
  let rootBusy: () => boolean = () => false
  const subagents = createAgentsState(() => props.sessionId, () => rootBusy())
  const groups = createGroupsState({ sessionID: () => props.sessionId })
  createEffect(() => {
    if (subagents.open()) void groups.refresh()
  })

  /** La session affichée : la racine, ou un sous-agent ouvert depuis la feuille (`display.ts`). */
  const nav = createSubagentNav({
    rootId: () => props.sessionId,
    nodes: subagents.nodes,
    rootTitle: () => props.title,
  })
  const shown = nav.shown
  const isChild = () => shown() !== props.sessionId

  /** La vue enfant n'existe qu'ouverte ; la racine reste toujours montée. */
  const root = createThreadView({
    id: () => props.sessionId,
    active: () => !isChild(),
    notify: props.onActivity,
  })
  const child = createThreadView({
    id: () => (isChild() ? shown() : undefined),
    active: isChild,
    notify: props.onActivity,
  })
  const active = createMemo(() => (isChild() ? child : root))
  const liveFeed = createLiveFeed(active)
  const body = () => active().body()
  /** Capture unique avant tout masquage : liste, carte, crumb, remplacement de corps (F-33/F-34). */
  const remember = () => nav.rememberScroll(shown(), body()?.scrollTop)
  /** Le tour de la racine : c'est lui qui fait naître les sous-agents, donc lui qui ouvre la veille. */
  rootBusy = root.busy

  const [agents, setAgents] = createSignal<AgentSummary[]>([])
  // Le compositeur charge ses listes comme l'accueil : commandes, entrées du dossier, fournisseurs.
  const [commands] = createResource(() => listCommands())
  const [folders] = createResource(() => listFileNodes("."))
  const [providers] = createResource(() => listProviders())

  /** La vue du panneau principal (ADR-017 §H L2) : un état d'écran, pas une route. */
  const [view, setView] = createSignal<ThreadView>("conversation")

  // La borne est la place que le fil laisse à son bloc : `body.parentElement` est le cadre (dont la
  // largeur est ce qu'on règle — s'y borner interdisait de s'agrandir), son parent est le fil.
  const threadWidth = useThreadWidth(
    () => body()?.parentElement?.parentElement?.clientWidth ?? window.innerWidth,
  )

  /**
   * Ce que cette session a réellement employé au dernier message. Pour un sous-agent, l'agent de la
   * **session enfant** prime : sans message utilisateur dans son fil, le compositeur retombait sur le
   * défaut `build` et le serveur réécrivait l'agent de la session (dérive constatée en QA).
   */
  const sessionSeed = createMemo(() => {
    const seed = lastSessionSeed(active().state())
    if (!isChild()) return seed
    const agent = nav.rowOf(shown())?.agent ?? seed?.agent
    return { agent, model: seed?.model, variant: seed?.variant }
  })
  // Les agents ne dépendent pas de la session : une seule lecture pour la vie de l'écran.
  onMount(() => {
    void listAgents()
      .then(setAgents)
      .catch(() => setAgents([]))
    onCleanup(bindThreadKeys(body))
  })

  /** Écrire : la vue active choisit la session, le chemin d'échec et la frontière de reprise. */
  const send = (payload: StartPayload, mode?: "queue" | "steer"): Promise<void> => {
    const current = active()
    current.setFailure()
    // Un prompt rend la parole : la frontière d'interruption n'a plus lieu d'être.
    current.resume.settled()
    return current.sender.send(payload, mode).catch((cause: unknown) => {
      current.setFailure(`Could not send — ${current.sender.reason(cause)}`)
    })
  }

  return (
    <div
      class="thread"
      data-session={shown()}
      classList={{ "is-agents-open": subagents.open() }}
      // Spread : `style()` rend un objet ; `Object.assign` sur une chaîne ne posait aucune variable (D-0030).
      style={{ ...threadWidth.style(), "--agents-width": `${subagents.width()}px` }}
    >
      {/* En-tête et fil d'Ariane forment **un seul** enfant de la grille : sans cela, le fil d'Ariane
          devenait la rangée `1fr` (ou une rangée implicite) et le corps pouvait passer dessous — le
          bouton retour recevait alors les clics du texte (`elementFromPoint` → `p.md-p`, QA). */}
      <div class="thread-top">
        <ThreadHead
          sessionId={shown()}
          title={nav.crumb()?.child ?? props.title}
          onBack={() => props.onBack()}
          view={view()}
          onView={(next) => { if (next !== "conversation") remember(); setView(nextView(view(), next)) }}
          onRefresh={() => {
            void listStreamMessages(shown())
              .then((history) => hydrateChat(shown(), history))
              .catch((cause: unknown) => active().setFailure(`Could not load this session — ${active().sender.reason(cause)}`))
          }}
          agents={{ count: subagents.count(), open: subagents.open(), onToggle: subagents.toggle }}
        />

        <Show when={nav.crumb()}>
          {(entry) => <ThreadCrumb parent={entry().parent} child={entry().child} onBack={() => { remember(); nav.backToParent() }} />}
        </Show>
      </div>

      <div class="thread-stage">
        {/* La racine reste montée sous l'enfant et sous `Logs` : masquée, elle garde ses nœuds et son
            défilement. C'est `ThreadBody` qui capture/rend la position, comme pour la vue Audit. */}
        <ThreadBody
          hidden={isChild() || view() !== "conversation"}
          onRef={(element) => { const previous = root.body(); if (previous && previous !== element) nav.rememberScroll(props.sessionId, previous.scrollTop); root.setBody(element) }}
          failure={root.failure()}
          ready={root.ready()}
          turns={root.turns()}
          now={root.clock}
          sessionRunning={root.busy()}
          status={root.state().status}
          body={root.body}
          questions={root.state().questions}
          onAnswer={root.answers.answer}
          onDismiss={root.answers.dismiss}
          resume={root.resume}
          interruptedAt={root.state().interruptedAt}
          restore={() => nav.restoreScroll(props.sessionId)}
        />

        <Show when={isChild()}>
          <ThreadBody
            hidden={view() !== "conversation"}
            onRef={(element) => { const previous = child.body(); if (previous && previous !== element) nav.rememberScroll(shown(), previous.scrollTop); child.setBody(element) }}
            failure={child.failure()}
            ready={child.ready()}
            turns={child.turns()}
            now={child.clock}
            sessionRunning={child.busy()}
            status={child.state().status}
            body={child.body}
            questions={child.state().questions}
            onAnswer={child.answers.answer}
            onDismiss={child.answers.dismiss}
            resume={child.resume}
            interruptedAt={child.state().interruptedAt}
            restore={() => nav.restoreScroll(shown())}
          />
        </Show>

        {/* Aucun panneau d'audit au repos : la vue n'existe que lorsqu'elle est choisie. La source est
            la projection du fil, donc l'audit est celui de **cette** session (D-0025). */}
        <Show when={view() === "logs"}>
          <Logs turns={active().turns()} />
        </Show>

      {/* Les poignées vivent **hors** du corps : dans le corps défilant, elles n'étaient atteignables
          qu'en haut du fil (`rect.top` mesuré à -3574). */}
      <ThreadGrip
        side="left"
        dragging={threadWidth.dragging()}
        onDrag={(event, side) => threadWidth.startResize(event, side, body())}
        onReset={threadWidth.reset}
        onNudge={(side, direction) => threadWidth.nudge(side, direction, body())}
      />
      <ThreadGrip
        side="right"
        dragging={threadWidth.dragging()}
        onDrag={(event, side) => threadWidth.startResize(event, side, body())}
        onReset={threadWidth.reset}
        onNudge={(side, direction) => threadWidth.nudge(side, direction, body())}
      />
      </div>

      <SubagentsPanel
        state={subagents}
        groups={groups}
        current={shown()}
        onOpen={(id) => { remember(); nav.openSession(id) }}
        map={() => (
          <SubagentMap
            rows={nav.rows()}
            current={shown()}
            onOpen={(id) => { remember(); nav.openSession(id) }}
            root={mapAnchor(props.sessionId, props.title, root.state(), root.busy())}
          />
        )}
      />
      <TodoStrip sessionId={shown()} />
      <ThreadLive live={liveFeed()} />

      <Composer
        variant="chat"
        sessionId={shown()}
        sessionSeed={sessionSeed()}
        busy={active().busy()}
        sendBlocked={isChild() && active().busy()}
        agents={agents()}
        providers={providers()}
        providersLoading={providers.loading}
        commands={commands() ?? []}
        folders={folders() ?? []}
        workspaces={[]}
        onScope={() => {}}
        onSend={send}
        onStop={active().sender.stop}
        history={promptTexts(active().turns())}
      />
    </div>
  )
}
