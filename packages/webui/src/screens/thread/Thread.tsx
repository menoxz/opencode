import { For, Show, createEffect, createMemo, createResource, createSignal, on, onCleanup, onMount } from "solid-js"
import type { ChatState } from "../../domain/stream"
import { abortSession, listStreamMessages, sendPrompt } from "../../transport/session"
import { listFileNodes } from "../../transport/files"
import { listAgents, type AgentSummary } from "../../transport/agents"
import { listCommands } from "../../transport/commands"
import { listProviders } from "../../transport/providers"
import { messageParts } from "../../domain/attachments"
import { bindThreadKeys, createThreadClock, createTurns, nearBottomAt, orderedMessages, promptTexts, scrollBodyToEnd } from "./runtime"
import { trackSession } from "./session"
import { chatState, hydrateChat } from "../../shell/live"
import { Composer, type StartPayload } from "../../ui/composer/Composer"
import { QuestionCard } from "./parts/QuestionCard"
import { ThreadEmpty } from "./parts/ThreadEmpty"
import { ThreadHead } from "./parts/ThreadHead"
import { ThreadLoading } from "./parts/ThreadLoading"
import { AgentsPanel } from "./parts/AgentsPanel"
import { TurnWindow } from "./parts/TurnWindow"
import { ThreadGrip } from "./parts/ThreadGrip"
import { TodoStrip } from "./parts/TodoStrip"
import { useThreadWidth } from "./width"
import { createAgentsState } from "./agents-state"
import { threadAnswers } from "./answers"
import { createThreadActivity } from "./activity"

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
 *  - **la décision de permission sort du fil** : elle passe au tiroir droit (`shell/PermissionDrawer`),
 *    qui ne se ferme pas tant qu'elle est en attente (ADR-017 §H L3). Une demande non résolue est un
 *    blocage : elle ne doit pas pouvoir être escamotée par un `Échap` ni par le défilement du fil.
 *  - **la question de l'agent reste dans le flux**, après le dernier tour : elle n'engage aucun droit,
 *    et se lit là où le regard est déjà.
 */
export function Thread(props: { sessionId: string; title?: string; onBack: () => void; onActivity?: (active: boolean) => void }) {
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
   * panneau sur le bord droit, et les deux doivent lire la même chose. Le poser dans le panneau aurait
   * obligé l'en-tête à deviner le compte — c'est le défaut qui avait mené au placement rejeté.
   */
  const subagents = createAgentsState(() => props.sessionId)
  const scrollToEnd = () => scrollBodyToEnd(body)

  /**
   * Réactif à l'identifiant, **sans démontage** (2026-11-07, 2ᵉ passe). Un `<Show keyed>` corrigeait la
   * session figée mais détruisait le contenu : `turns: 48 → 0 → 4`, d'où le clignotement.
   */
  createEffect(
    on(
      () => props.sessionId,
      (id) => {
        // L'état est **toujours** celui de la session affichée (correctif du 2026-11-11) : la version
        // précédente ne le posait que si le cache était chaud, donc une session froide héritait de l'état
        // de la précédente — questions et permissions comprises. Le chargement se signale par `ready`,
        // pas en gardant un état étranger : le corps n'est pas démonté, donc rien ne clignote.

        const cached = chatState(id)
        setState(cached)
        setReady(cached.order.length > 0)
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
    onCleanup(bindThreadKeys(() => body))
  })

  /** `mode` : `queue` (le serveur parque l'invite) ou `steer` (dans le tour en cours, `metadata.steer`). */
  const send = async (payload: StartPayload, mode?: "queue" | "steer"): Promise<void> => {
    setFailure()
    try {
    const parts = messageParts(payload.text, payload.attachments, { steer: mode === "steer" })
    // `run` porte l'état « en cours » de l'envoi : le bouton d'arrêt apparaît au geste, pas au sondage.
    await activity.run(() =>
      sendPrompt(props.sessionId, parts, { agent: payload.agent, model: payload.model, variant: payload.variant }),
    )
      scrollToEnd()
    } catch (cause) {
      setFailure(`Could not send — ${message(cause)}`)
    }
  }


  const stop = () => {
    void abortSession(props.sessionId).catch((cause: unknown) => setFailure(`Could not stop — ${message(cause)}`))
  }

  // Les contrôles du fil (permission, question) sont sortis dans `answers.ts` : ils ne dépendent pas du
  // rendu, et le fichier dépassait le plafond de 250 lignes avec eux.
  const answers = threadAnswers(props.sessionId, (cause: unknown) => setFailure(message(cause)))
  const { activity, busy } = createThreadActivity(() => props.sessionId, () => state().status, props.onActivity)

  return (
    <div class="thread" classList={{ "is-agents-open": subagents.open() }} style={threadWidth.style()}>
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
        agents={{ count: subagents.count(), open: subagents.open(), onToggle: subagents.toggle }}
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

        <TurnWindow turns={turns()} now={clock} sessionRunning={busy()} body={() => body} />

        <For each={state().questions}>
          {(request) => (
            <QuestionCard request={request} onReply={answers.answer} onReject={answers.dismiss} />
          )}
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

      <AgentsPanel state={subagents} />

      <TodoStrip sessionId={props.sessionId} />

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
        onStop={stop}
        history={promptTexts(turns())}
      />
    </div>
  )
}

/** Le texte d'une erreur, quelle que soit sa forme côté transport. */
function message(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause)
}