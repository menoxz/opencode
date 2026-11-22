import { createSignal, type Accessor } from "solid-js"
import { emptyChatState, type ChatState } from "../../domain/stream"
import { chatState, patchChat } from "../../shell/live"
import { createThreadActivity } from "./activity"
import { threadAnswers } from "./answers"
import { trackShownSession } from "./attach"
import { createThreadClock, createTurns, nearBottomAt, scrollBodyToEnd } from "./runtime"
import { threadResume, threadSender } from "./sending"

/**
 * Une **vue de session** : l'état, la projection, l'horloge, les contrôles, la reprise et l'envoi d'un
 * fil — tout ce qui appartient à un identifiant de session.
 *
 * `D-0027` en monte deux : la racine et l'enfant. Les séparer est ce qui permet de garder le corps du
 * parent **monté** pendant la lecture d'un enfant : son état ne change pas de cible, donc ses `.turn`
 * ne sont pas recréés et son défilement est capturé/rendu par `ThreadBody` comme pour la vue `Logs`.
 *
 * Une vue sans identifiant (enfant refermé) reste vide : elle n'ouvre aucune connexion et ne sonde pas.
 */
export function createThreadView(options: {
  id: Accessor<string | undefined>
  /** Seule la vue active rapporte l'activité au rail : un parent masqué ne doit pas marquer le fil. */
  active: Accessor<boolean>
  notify?: (active: boolean) => void
}) {
  const initial = options.id()
  const [state, setState] = createSignal<ChatState>(initial ? chatState(initial) : emptyChatState(""))
  const [ready, setReady] = createSignal(state().order.length > 0)
  const [failure, setFailure] = createSignal<string>()
  let body: HTMLDivElement | undefined

  const clock = createThreadClock(state)
  const turns = createTurns(state)
  const nearBottom = () => nearBottomAt(body)
  const scrollToEnd = () => scrollBodyToEnd(body)
  const sessionId = () => options.id() ?? ""

  trackShownSession({
    shown: options.id,
    body: () => body,
    state,
    setState,
    setReady,
    setFailure,
    nearBottom,
    scrollToEnd,
  })

  const { activity, busy } = createThreadActivity(
    sessionId,
    () => state().status,
    (active) => {
      if (options.active()) options.notify?.(active)
    },
  )

  const sender = threadSender({
    sessionId,
    fail: setFailure,
    scrollToEnd,
    run: (work) => activity.run(work),
    /** Après un arrêt réussi seulement : c'est le dernier message assistant qui a été coupé. */
    stopped: () => resume.interrupted(),
  })

  const answers = threadAnswers(sessionId, (cause: unknown) => setFailure(sender.reason(cause)))

  const resume = threadResume({
    sessionId,
    state,
    turns,
    patch: (change) => patchChat(sessionId(), change),
    fail: setFailure,
    /** Le geste de reprise passe par le même chemin qu'un envoi, sans pièce jointe. */
    send: (text) => {
      setFailure()
      resume.settled()
      return sender.send({ text, attachments: [] }).catch((cause: unknown) => {
        setFailure(`Could not send — ${sender.reason(cause)}`)
      })
    },
  })

  return {
    sessionId,
    state,
    setState,
    setFailure,
    turns,
    clock,
    ready,
    failure,
    busy,
    answers,
    resume,
    sender,
    scrollToEnd,
    body: () => body,
    setBody: (element: HTMLDivElement | undefined) => {
      body = element
    },
  }
}

export type ThreadViewState = ReturnType<typeof createThreadView>
